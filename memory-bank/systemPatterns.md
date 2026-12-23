# System Patterns — AgroMind Climate Coach

*Cline Memory Bank. Last updated: 2026-12-13.*

## Architecture

```
client/  React + Vite + TypeScript PWA  → Vercel (client only)
server/  Express + Mongoose + JWT + Zod → Render
shared/  Shared TypeScript types (@agromind/shared)
```

MongoDB is the primary store. Vercel deploys the client only —
server-only commits get no Vercel checks (expected, not a failure);
verify server changes against the live Render API. Client commits do
get Vercel statuses. The PWA caches old versions on phones — a stale
phone UI after deploy is usually cache, not a failed deploy.

## Key patterns

- **One LLM provider switch** (`server/src/services/llm.ts`):
  `LLM_PROVIDER=gemini` (default, production) or `ollama` (opt-in
  local). Same grounded prompts, same validation, same source-only
  fallback for both. Photo diagnosis is Gemini-only; local provider
  returns `vision_not_supported_by_provider`.
- **Grounded retrieval pipeline:** agentic intent routing →
  contextual + corrective retrieval over curated cited chunks →
  grounding self-check (LangGraph by default; Mastra and Google ADK
  implementations also present). Answers must cite real chunk indexes.
  **No Graph RAG — never claim it.**
- **Env-gated storage** (`server/src/services/storageModes.ts`,
  reported on `GET /api/health` as `storage`): pgvector/Neon semantic
  retrieval (Gemini `gemini-embedding-001`, 768 dims, HNSW, similarity
  floor 0.30, keyword fallback), Backblaze B2 private bucket +
  presigned URLs (only the object key persisted; base64 fallback),
  Upstash Redis cache (in-memory fallback). Zero env vars = previous
  behaviour exactly. Backends provisioned 2026-12-13; see
  `../docs/storage.md`.
- **Curated data as code** (`server/src/data/`): marketData,
  marketHistory, pestRisks, yieldData, fertilizerRules, districts
  (64 districts + 503 upazilas, regression-tested), cropLookup. Every
  figure carries source/date/unit. Market history points are appended
  only from approved weekly board refreshes, same commit as the
  snapshot.
- **ML as lookup:** SPAS-Dataset-BD RandomForest memorises profiles →
  served as district+season recorded-crop lookup; live weather is
  never an input. Dataset defects (e.g. a `#REF!` crop name) are
  filtered in the build script and regression-tested.
- **MCP server:** 5 tools (crop_recommendations, market_prices,
  weather_forecast, pest_risks, yield_estimate) over Streamable HTTP
  (`/mcp`) and local stdio, reusing REST services.
- **Fixed vocabularies:** risk types exactly `heat`, `heavy_rain`,
  `drought`, `cold_wave`; crop stages exactly `sowing | vegetative |
  flowering | ripening | harvest`.
- **i18n parity:** every user-facing string in both
  `client/src/i18n/bn.json` and `en.json`; key counts must match.
- **Design system:** HSL CSS variables in
  `client/src/styles/globals.css`; shared PageHeader light banner +
  tinted card headers across farmer/officer/admin; detailed blocks
  collapsed by default behind one clickable header.

## Verification pattern (non-negotiable)

Build + full test suites green locally → push → independently verify
the fetched remote tree (diff, build, test) and the live deployment →
only then declare done. After adding a server dependency, boot the
built server once locally (mocked tests missed the web-push v4
no-default-export crash). Count underlying data; never trust header
comments or labels (the "64 districts" file once held 43 unique
districts).
