# Storage architecture (Track 5)

AgroMind's primary database remains **MongoDB** (users, farms, community,
knowledge chunks, …). Track 5 adds three **env-gated** storage backends.
With **zero new environment variables set, behaviour is exactly as before**:
keyword RAG retrieval, base64 community photos, in-memory cache. Each
backend activates only when its variables are set on the server (Render →
agromind-api → Environment), and every backend failure falls back to the
previous behaviour instead of breaking a request.

> **Current state (verified 2026-12-13):** all three backends **are
> provisioned in production** — Neon Postgres + pgvector (semantic RAG
> retrieval), Backblaze B2 **private** bucket `agromind-images`
> (community photos via presigned GET URLs), and Upstash Redis
> (forecast/market cache) — confirmed via `GET /api/health` (`storage`
> reports semantic retrieval / `b2` / `redis`). The env-gated fallbacks
> below remain in force: if a backend's env vars are removed or it
> fails at runtime, the server degrades to keyword retrieval / base64
> photos / in-memory cache instead of breaking requests.

Mode reporting lives in one place — `getStorageModes()`
(`server/src/services/storageModes.ts`) — and is exposed on
`GET /api/health` as `storage`. It reports **configuration**, not
reachability.

## 1. Vector DB — Postgres + pgvector (semantic RAG)

- **What:** embeddings of the verified knowledge chunks
  (`KnowledgeChunk` in MongoDB stays the source of truth) in a Postgres
  table `knowledge_chunk_embeddings` (`vector(768)`, HNSW cosine index).
  The AI assistant's Q&A retrieval (`qaRetrieval.ts`) tries semantic
  search first **only when** `DATABASE_URL` and an embedding key are set;
  on any failure, or when nothing clears the similarity floor (0.30), the
  existing keyword scoring runs unchanged.
- **Embeddings:** Gemini `gemini-embedding-001` (768 dims requested explicitly) via
  `GEMINI_API_KEY`, or the existing `LLM_API_KEY` when
  `LLM_PROVIDER=gemini`. No key = vector path disabled. There is
  deliberately **no local hashing fallback** — a hash is not semantic
  similarity and is never presented as such.
- **Env vars:** `DATABASE_URL` (required), `GEMINI_API_KEY` (optional if
  `LLM_API_KEY` + `LLM_PROVIDER=gemini` already set), `EMBEDDING_MODEL`
  (optional, default `gemini-embedding-001`; changing it requires a table
  rebuild if dimensions differ).
- **Activation (Neon) — done in production 2026-12-13; steps kept for re-provisioning:**
  1. Create a free project at neon.tech; copy the connection string
     (keep `?sslmode=require`).
  2. Set `DATABASE_URL` on Render (agromind-api → Environment).
  3. From a machine with the repo + server env:
     `npm run storage:init-vectors --workspace=server` (creates the
     `vector` extension, table, index — idempotent), then
     `npm run storage:ingest-vectors --workspace=server` (embeds every
     verified chunk; re-run after seeding new knowledge).
  4. Verify `GET /api/health` → `storage.vector.retrieval: "semantic"`.
- Only **verified** chunks from **verified** sources are embedded — the
  same eligibility rule as keyword retrieval.

## 2. Object storage — Backblaze B2 (community photos)

- **What:** community photo posts. Today the photo is a base64 data URL
  (≤2 MB, validated server-side) stored in MongoDB. With B2 configured,
  the decoded image is uploaded to the bucket
  (`community/YYYY/MM/<uuid>.<ext>`) and only the object **key** is
  stored (`media.key` instead of `media.dataUrl`). An upload failure
  falls back to base64 — a post is never lost.
  (B2 chosen 2026-12-12: free tier needs no payment card. The client is
  the S3-compatible `@aws-sdk/client-s3`; the signing region is derived
  from the endpoint host.)
- **Private bucket + presigned URLs:** free-tier B2 buckets cannot be
  public (public buckets require payment history), so keep the bucket
  **private**. The persisted record is the key, never a URL — every
  read (community list/create/pin/incentive responses, admin moderation
  list) generates a fresh **presigned GET URL** (7-day expiry, the
  SigV4 maximum) via `@aws-sdk/s3-request-presigner`, so images always
  display and no expiring URL is ever stored. Legacy base64 photos and
  external video links pass through unchanged.
- **Env vars (first four required):** `B2_ENDPOINT` (the bucket's S3
  endpoint, e.g. `https://s3.us-west-004.backblazeb2.com`),
  `B2_ACCESS_KEY_ID`, `B2_SECRET_ACCESS_KEY`, `B2_BUCKET`.
  `B2_PUBLIC_URL` is **optional** — set it only if the bucket later
  becomes public or sits behind a CDN; then plain public URLs
  (`<B2_PUBLIC_URL>/<key>`) are used instead of presigning.
- **Activation (Backblaze) — done in production 2026-12-13; steps kept for re-provisioning:**
  1. Create a B2 bucket (**private**) — note its S3 endpoint
     (`https://s3.<region>.backblazeb2.com`).
  2. Create an application key scoped to the bucket (read/write);
     note the keyID / applicationKey pair.
  3. Set the four required `B2_*` vars on Render (leave
     `B2_PUBLIC_URL` unset) and redeploy.
  4. Verify `GET /api/health` → `storage.objectStorage.mode: "b2"`,
     then post a community photo and confirm the returned `media.url`
     is a presigned B2 URL that loads the image.
- Existing base64 photos keep working; they are not migrated.

## 3. Cache / KV — Redis (forecast + market responses)

- **What:** the 7-day forecast response (1 h TTL, same as the previous
  in-memory cache) and the market list/detail responses (1 h TTL; the
  underlying board snapshot only changes on an approved refresh +
  deploy). With `REDIS_URL` set these live in Redis, shared across
  instances/restarts; without it, the in-process memory cache is used —
  exactly the previous behaviour. Any Redis error falls back to memory;
  a cache failure never breaks a request.
- **Env vars:** `REDIS_URL` (Upstash `rediss://…` URLs work as-is).
- **Activation (Upstash) — done in production 2026-12-13; steps kept for re-provisioning:**
  1. Create a free Redis database at upstash.com; copy the `rediss://`
     connection URL.
  2. Set `REDIS_URL` on Render and redeploy.
  3. Verify `GET /api/health` → `storage.cache.mode: "redis"`.

## Env var summary (set in production since 2026-12-13; required to activate)

| Variable | Service | Needed for |
|---|---|---|
| `DATABASE_URL` | Neon (Postgres + pgvector) | Semantic RAG |
| `GEMINI_API_KEY` | Google AI (or reuse `LLM_API_KEY`) | Embeddings |
| `REDIS_URL` | Upstash Redis | Shared cache |
| `B2_ENDPOINT` | Backblaze B2 | Photo storage |
| `B2_ACCESS_KEY_ID` | Backblaze B2 | Photo storage |
| `B2_SECRET_ACCESS_KEY` | Backblaze B2 | Photo storage |
| `B2_BUCKET` | Backblaze B2 | Photo storage |
| `B2_PUBLIC_URL` | Backblaze B2 | Optional: public bucket/CDN only |

Dependencies added: `pg`, `ioredis`, `@aws-sdk/client-s3`,
`@aws-sdk/s3-request-presigner` (server only).
All clients are created lazily and only when configured, so an
unconfigured deploy never opens a connection to any of them.
