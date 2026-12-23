# Architecture — AgroMind Climate Coach

*BMAD role: **Architect**. Last updated: 2026-12-13.*

## System overview

```
Farmer / Officer / Admin (PWA, Bangla-first)
        │  HTTPS
        ▼
client/  React + Vite + TypeScript  ── Vercel (client only)
        │  REST /api/*, MCP /mcp
        ▼
server/  Express + Mongoose + JWT + Zod  ── Render
        ├── MongoDB            primary store (users, farms, community, knowledge)
        ├── Gemini API         production LLM + vision diagnosis + embeddings
        ├── NASA POWER         weather/risk pipeline
        ├── Open-Meteo         7-day forecast (browser-direct fallback)
        ├── MODIS              farm NDVI observations
        ├── Ollama (opt-in)    local LLM provider, same grounded prompts
        └── Env-gated storage  pgvector/Neon · Backblaze B2 · Upstash Redis
shared/  Shared TypeScript types (@agromind/shared)
```

Live: client https://agromind-climate-coach.vercel.app ·
API https://agromind-api-ngj2.onrender.com. Vercel deploys the client
only — server-only commits get no Vercel checks (expected); server
changes are verified against the live Render API.

## Repository layout

- `client/` — React + Vite + TS PWA. i18n in `client/src/i18n/bn.json` +
  `en.json` (key counts must match). Theme colours are HSL CSS variables
  in `client/src/styles/globals.css`.
- `server/` — Express API. Routes in `server/src/routes/`
  (auth, farm, cropCare, assistant, advisor, agents, market, weather,
  risk, yield, community, officer, admin, ledger, push, system, …),
  services in `server/src/services/` (advisor + LangGraph pipeline,
  retrieval, grounding check, llm provider switch, NASA POWER, MODIS,
  storage modes, …), curated data in `server/src/data/`
  (marketData, marketHistory, pestRisks, yieldData, fertilizerRules,
  districts, cropLookup, …).
- `shared/` — shared types. Crop stages exactly
  `sowing | vegetative | flowering | ripening | harvest`; risk types
  exactly `heat`, `heavy_rain`, `drought`, `cold_wave`.
- `docs/`, `specs/` (Spec-Kit style), `memory-bank/` (Cline),
  `docs/bmad/` (this folder).

## Key design decisions

1. **Grounded AI, provider-independent.** `server/src/services/llm.ts`
   has one provider switch (`gemini` default/production, `ollama`
   opt-in local). Both receive the same grounded prompts (verified
   source excerpts only, strict JSON out) and the same validation:
   answers must cite real chunk indexes, ungrounded output is rejected,
   failures fall back to the source-only answer. Photo diagnosis is
   Gemini-only; the local provider returns
   `vision_not_supported_by_provider` rather than pretending.
2. **Retrieval honesty.** Keyword retrieval over the curated knowledge
   base is the zero-config default. pgvector semantic retrieval
   (Gemini `gemini-embedding-001`, 768 dims, HNSW cosine, similarity
   floor 0.30) activates only when `DATABASE_URL` + an embedding key
   are set, and falls back to keyword on any failure. There is
   deliberately no local hashing "embedding" fallback — a hash is not
   semantic similarity.
3. **Env-gated integrations degrade honestly.** Gemini, VAPID push,
   super-admin email, B2, Redis, pgvector: unconfigured means a clear
   "not configured" state, never a fake success. Storage backends were
   provisioned 2026-12-13; `GET /api/health` reports configured modes
   under `storage`, and `GET /api/system/ai-status` is the runtime
   source of truth for AI capability claims.
4. **Private object storage.** Free-tier B2 buckets cannot be public,
   so the bucket stays private; only the object key is persisted and
   every read generates a fresh presigned GET URL (7-day expiry).
   Upload failure falls back to base64 — a post is never lost.
5. **ML served as lookup.** The SPAS-Dataset-BD RandomForest memorises
   dataset profiles, so crop recommendation is a district + season
   lookup of recorded crops; live weather is never fed to the model.
6. **MCP server.** Five tools (crop_recommendations, market_prices,
   weather_forecast, pest_risks, yield_estimate) over Streamable HTTP
   (`/mcp`) and local stdio, reusing the same services as the REST API.
7. **Data provenance.** Curated data files carry source/date/unit;
   market history points are appended only from approved weekly board
   refreshes, in the same commit as the snapshot update.

## Build, test, deploy

```bash
npm install            # workspaces: shared, server, client
npm run build          # tsc + vite build, all workspaces
npm test               # vitest, all workspaces
npm run lint           # tsc --noEmit per workspace
# Server tests on the dev VM:
TMPDIR=~/workspace/.tmp-mongo npx vitest run --testTimeout=60000   # in server/
```

Verify-then-push: build + full suites green locally; after pushing,
independently verify the fetched remote tree (diff, build, test) and
the live deployment. After adding a server dependency, boot the built
server once locally — mocked tests cannot catch import-shape crashes
(web-push v4 has no default export; learned the hard way).
