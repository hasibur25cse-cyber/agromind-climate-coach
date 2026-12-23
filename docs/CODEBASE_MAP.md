# AgroMind Codebase Map

One-page orientation for a new team member. Written 2026-12-23; paths
verified against the tree at that date. Companion: `docs/RUNBOOK.md`
(operations), `AGENTS.md` (agent rules), `PROJECT_RULES.md` (binding
project rules).

## Shape

npm workspaces monorepo, TypeScript everywhere, Bangla-first UI.

```
client/   React 18 + Vite + Tailwind PWA (deployed on Vercel)
server/   Express 4 + Mongoose + Zod API   (deployed on Render)
shared/   @agromind/shared — shared types/constants; build it FIRST
docs/     design/ops documents (this file, RUNBOOK.md, storage.md, ...)
specs/    feature specs (crop market, photo diagnosis, AI assistant)
scripts/  repo scripts (check-secrets.mjs, tunnel-demo.sh)
```

Build order is load-bearing: shared → server/client. `render.yaml`,
`vercel.json` and CI all encode it; keep them in sync.

## Commands (from repo root)

```bash
npm install
npm run build --workspace=@agromind/shared   # always first
npm run dev                                  # server + client together
npm run build                                # all workspaces
npm test                                     # all workspaces
npm run check:secrets                        # committed-secret scan
```

Server tests need a writable temp dir and a longer timeout (in-memory
MongoDB):

```bash
cd server && TMPDIR=~/workspace/.tmp-mongo npx vitest run --testTimeout=60000
```

CI (`.github/workflows/ci.yml`) runs three jobs on push/PR: secret
scanning, client (typecheck, tests, ESLint, build), server (typecheck,
build, tests) on Node 20.

## Client (`client/src/`)

- `pages/` — routes: `landing`, `login`, `register`, `legal`, `demo`,
  `pitch`, `about-ai`, `docs`; `pages/app/` farmer app (dashboard,
  assistant, marketplace, community, market, settings, ...);
  `pages/officer/`, `pages/admin/`.
- `components/` — `ui/` primitives, `common/`, `domain/` feature cards,
  `layout/` shells + notification bell, `landing/`.
- `i18n/bn.json` + `i18n/en.json` — every user-facing string, key parity
  enforced by `client/tests/i18n-keys.test.ts`. Bangla is the default.
- `api/` — typed API client/hooks; `lib/` — formatting, offline cache,
  speech, sharing helpers; `providers/`, `guards/` (auth/role).
- The dashboard's top four cards (করণীয়, আবহাওয়া, আবর্তন, সার সরঞ্জাম)
  must not be changed without explicit owner approval.

## Server (`server/src/`)

- `server.ts` entry, `app.ts` mounts every `/api/*` router,
  `config/env.ts` is the env schema + inventory source of truth.
- `routes/` — one file per surface (auth, farms, assistant, advisor,
  marketplace, community, market, weather, officer, admin, system,
  health, push, notifications, support, ...).
- `services/` — the logic: `llm.ts` (Gemini chain + fallback),
  `advisorGraph.ts`/`advisorQa.ts` (LangGraph pipeline + legacy),
  `retrieval.ts`/`ragUpgrades.ts` (RAG), `diagnosis.ts`,
  `fertilizerOcr.ts`, `weatherForecast.ts`, `nasaPower.ts`,
  `modisNdvi.ts`, `cropRecommend.ts`, `scheduler.ts`, `push.ts`,
  `objectStorage.ts`/`vectorStore.ts`/`cache.ts` (env-gated storage),
  `aiStatus.ts`/`capabilities.ts` (honest status registries).
- `data/` — curated, sourced data: `districts.ts` (64 districts /
  503 upazilas), `marketData.ts` (dated DAM/TCB snapshot — never a live
  feed claim), `pestRisks.ts`, `yieldData.ts`, `fertilizerRules.ts`,
  `cropLookup.ts`, `knowledgeSeed.ts`. Every figure carries source/date.
- `models/` — Mongoose schemas (User, Farm, CropCareLog, CommunityPost,
  Marketplace, Notification, AuditLog, ...).
- `mcp/` — three read-only MCP servers (`/mcp`, `/mcp-market`,
  `/mcp-officer`) + stdio entries; `agents/` — LangGraph/Mastra/ADK and
  external-MCP consumers (env-gated, see `docs/mcp-used.md`).
- `scripts/` — `seedAdmin.ts`, `seedKnowledge.ts`, `initVectorStore.ts`,
  `evalRag.ts`. `risk/` — versioned risk rules JSON (copied into dist
  by the server build script; risk types are exactly `heat`,
  `heavy_rain`, `drought`, `cold_wave`).
- `server/tests/` — Vitest + supertest + in-memory MongoDB.

## Shared (`shared/src/index.ts`)

Domain types and constants used by both sides. Note: the client still
redefines some types locally in `client/src/api/types.ts` — when a
server enum changes, check both places (known debt, below).

## Honesty rules that shape the code

- No fabricated data, prices, doses or testimonials; unavailable data is
  an honest empty state. Chemical doses/pesticide names are never
  invented by the AI path.
- Env-gated subsystems (pgvector, B2, Redis, VAPID push, scheduler,
  webhooks, external MCP) degrade honestly when unconfigured;
  `GET /api/system/ai-status` reports the real mode.
- No Graph RAG, no fine-tuning, no live market prices — never claim
  them in UI, docs or submissions.

## Known debt (deliberately deferred past the 2026-12-26 presentation)

Do these only with full build/test verification, one at a time:

1. **Model names in one place.** Gemini model literals currently live in
   `server/src/services/llm.ts` (`GEMINI_FALLBACK_MODELS`),
   `server/src/services/tokenOptimization.ts` (default cheap/standard +
   a mirrored retired-model regex), `server/src/services/aiStatus.ts`
   (literals + regex) and `server/src/config/env.ts` (LLM_MODEL
   default). Centralise into one constants module with re-exports so
   existing imports keep working; the fallback chain order must not
   change.
2. **Test code in the production build.** `server/tsconfig.json`
   includes `tests/**`, so compiled tests ship in `server/dist`. Add
   `server/tsconfig.build.json` (src only) for the build script while
   keeping `tsc --noEmit` typechecking tests; verify dist layout
   (`dist/src/server.js`, risk JSON copy) is unchanged and boot the
   built server.
3. **Node version pin.** CI uses Node 20; there is no `engines` field or
   `.nvmrc`. Pin both to the CI version after confirming the Render and
   Vercel runtimes, so the pin cannot silently change production.
4. **Dead client components.** `client/src/components/landing/HeroIllustration.tsx`,
   `client/src/components/landing/RiskPreview.tsx` and
   `client/src/components/ui/tooltip.tsx` are imported nowhere (verified
   by import-graph scan 2026-12-23); removing the last also drops the
   `@radix-ui/react-tooltip` dependency. Verify with client typecheck +
   tests + build.
5. **Client duplicate types** (see Shared above) and the large-file
   splits (`admin.routes.ts`, `llm.ts`, client `types.ts`) — worthwhile,
   but only as dedicated, test-covered refactors.
