# Tech Context — AgroMind Climate Coach

*Cline Memory Bank. Last updated: 2026-12-13.*

## Stack

- **Client:** React + Vite + TypeScript PWA (npm workspace `client/`),
  Bangla-first i18n (`bn.json`/`en.json`), HSL CSS-variable theme,
  Recharts + ECharts + D3 charts, Leaflet maps.
- **Server:** Express + Mongoose + JWT + Zod (workspace `server/`),
  routes in `server/src/routes/`, services in `server/src/services/`,
  curated data in `server/src/data/`.
- **Shared:** TypeScript types in `shared/` (`@agromind/shared`).
- **Database:** MongoDB primary. Env-gated: Postgres + pgvector on
  Neon (semantic retrieval), Backblaze B2 (community photos, private
  bucket + presigned URLs), Upstash Redis (cache). Provisioned
  2026-12-13; zero-env defaults unchanged (`../docs/storage.md`).
- **AI:** Gemini API in production (chat, vision diagnosis,
  `gemini-embedding-001` embeddings). LangGraph assistant pipeline by
  default; Mastra and Google ADK agent implementations present. MCP
  server (Streamable HTTP `/mcp` + stdio, 5 tools). Opt-in Ollama
  local-LLM provider (`../docs/local-llm.md`); benchmarked models:
  Qwen 2.5 3B, Gemma 2 2B, Llama 3.2 3B, Phi-3-mini — all Q4_K_M GGUF
  via Ollama, plus llama.cpp (`../docs/local-llm-benchmark.md`).
- **ML:** RandomForest on public SPAS-Dataset-BD (64 districts, 73
  crops, Kharif 1/Kharif 2/Rabi), served as district+season lookup.
- **External data:** NASA POWER (weather/risk), Open-Meteo (7-day
  forecast, browser-direct fallback — Render egress can be blocked),
  MODIS NDVI, DAM/TCB price boards (dated snapshot), BBS Yearbook of
  Agricultural Statistics 2025 (yields).

## Development setup

```bash
npm install                 # workspaces: shared, server, client
npm run dev                 # server + client (concurrently)
npm run build               # tsc + vite build, all workspaces
npm test                    # vitest, all workspaces
npm run lint                # tsc --noEmit per workspace
# Server tests on the dev VM (in-memory MongoDB):
TMPDIR=~/workspace/.tmp-mongo npx vitest run --testTimeout=60000   # in server/
```

## Deployment

- Client → Vercel (client only): https://agromind-climate-coach.vercel.app
- API → Render: https://agromind-api-ngj2.onrender.com
- Server-only commits get no Vercel checks (expected). Verify server
  changes via the live Render API; verify client commits via Vercel
  statuses + the fetched remote tree.
- PWA caches old versions on phones; share-preview OG tags are live.

## Constraints & gotchas

- Free tiers only; no payment card available for some providers
  (Cloudflare R2 dropped for that reason → card-free Backblaze B2;
  never add a card to Upstash — reportedly converts free DB to paid).
- `ollama pull` was blocked on the dev VM (manifest never progressed);
  models were fetched as GGUF from Hugging Face and registered with
  `ollama create`. On a normal network `ollama pull` gives the same
  models.
- Local CPU inference is slow (~55–67 s/answer on the shared dev VM);
  the Ollama path allows 120 s per request. Production stays Gemini.
- web-push v4 is ESM with no default export — `import * as webpush`.
  Boot the built server after adding any server dependency.
- Secret hygiene: never print/log/commit secret values; report
  presence/absence by name only.
