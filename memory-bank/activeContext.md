# Active Context — AgroMind Climate Coach

*Cline Memory Bank. Last updated: 2026-12-13.*

## Current focus

Round-3 improvement work on top of the live platform: more local-LLM
models genuinely benchmarked (Llama 3.2 3B + Phi-3-mini added
2026-12-13, see `../docs/local-llm-benchmark.md`), BMAD-METHOD planning
docs (`../docs/bmad/`), and this Cline Memory Bank. All additive;
nothing removed or silently changed.

## Recent changes (verified, live)

- **2026-12-13:** storage backends provisioned — Neon (pgvector),
  Backblaze B2 (private bucket `agromind-images`, presigned URLs),
  Upstash Redis. Code was already env-gated; runtime truth is
  `GET /api/health` → `storage` and `GET /api/system/ai-status`.
- **2026-12-12:** submission-tech go-live — MCP server (5 tools, HTTP +
  stdio), LangGraph assistant pipeline (parity-tested), Mastra +
  Google ADK agents, Ollama/llama.cpp local LLM benchmarked (Qwen 2.5
  3B, Gemma 2 2B), ECharts + D3 charts, AI system-status section.
  Server 439/439, client 123/123 tests at go-live.
- **2026-12-11/12:** seven features live — 7-day forecast, photo
  disease ID, expense–income ledger, Web Push, BBS yield prediction,
  MODIS NDVI chart, farm report PDF; share-preview OG tags.
- **2026-12-10:** Round 2 complete (14 points); gorgeous frontend with
  licence-verified Wikimedia photos; price-history card; dashboard
  market card; community badge/pin/search; districts data rebuilt to
  a true 64 districts + 503 upazilas with regression test.
- **Weekly market-price refresh** (Mondays): collects DAM/TCB board
  prices, sends a Bengali preview for approval, never auto-edits or
  pushes.

## Next steps / open items

- User-side checks: VAPID keys on Render + push test-send from
  Settings; try a real leaf photo for disease ID (live Gemini smoke
  test).
- Confirm pgvector activation end-to-end (init + ingest scripts) now
  that Neon is provisioned; verify `storage.vector.retrieval` on
  `GET /api/health`.
- Big-text (বড় লেখা A/A+) idea is parked by the user — do not nag;
  preview branch kept.
- Design changes always previewed + approved before going live.

## Active decisions

- Production LLM = Gemini; local models are an offline grounded
  fallback only (free-running Bangla quality is poor — measured, not
  assumed).
- Market data = verified dated snapshot; never claimed live.
- Claim only implemented tech; Graph RAG / fine-tuning never claimed;
  env-gated backends described by their actual provisioning state.
- If a step needs user approval, skip it and keep parallel work
  moving; approvals are batched later.
