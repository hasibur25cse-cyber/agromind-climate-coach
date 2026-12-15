# Progress — AgroMind Climate Coach

*Cline Memory Bank. Last updated: 2026-12-13.*

## What works (live & verified)

- **Farm management:** My Crops (cards, detail, care history,
  disease/pest risk, Smart Alerts, AI recommendation with estimate
  disclaimer), expense–income ledger, farm report print-to-PDF,
  64 districts + 503 upazilas all-Bangla data (regression-tested).
- **AI assistant:** agriculture-only, 5 Quick Actions, synced with My
  Crops; agentic routing + contextual/corrective retrieval + grounding
  self-check; LangGraph pipeline default, Mastra + Google ADK agents
  present; Gemini production, Ollama opt-in local provider with the
  same grounding rules.
- **Photo disease ID:** Gemini vision constrained to the verified
  pest/disease list, honest unclear result, no pesticide names/doses.
- **Weather & risk:** NASA POWER pipeline (risk types exactly `heat`,
  `heavy_rain`, `drought`, `cold_wave`); 7-day Open-Meteo forecast
  with browser-direct fallback; BMD link + manual warning banner.
- **Market:** verified dated DAM/TCB snapshot, dashboard market card,
  price-history card from real board points only, weekly refresh with
  approval preview.
- **ML & data:** SPAS-Dataset-BD crop recommendation as district+season
  lookup; BBS 2025 yield prediction; MODIS NDVI chart (gaps stay gaps).
- **Community/officer/admin:** verified-officer badge, pinned posts,
  district-scoped search, officer approval, user/support management,
  AI system-status section, Web Push (officer reply + district advice).
- **Platform:** MCP server (5 tools, HTTP + stdio); ECharts + D3 +
  Recharts + Leaflet; env-gated pgvector/B2/Redis storage, provisioned
  2026-12-13; AI-DLC docs (AGENTS.md, Claude Skills, Spec-Kit specs,
  Cursor rules, BMAD docs, this Memory Bank).
- **Local LLM:** genuinely run and benchmarked — Qwen 2.5 3B, Gemma 2
  2B (2026-12-12), Llama 3.2 3B, Phi-3-mini (2026-12-13), Q4_K_M GGUF
  via Ollama; llama.cpp also run. Verbatim answers and honest quality
  notes in `../docs/local-llm-benchmark.md`.

## What's left / known limitations

- **Market prices are a dated snapshot, not live** — no official live
  API exists; history grows only via approved weekly refreshes.
- **Local-LLM Bangla is poor free-running** and slow on CPU
  (~55–67 s/answer on the shared dev VM); grounded use only,
  production stays Gemini; photo diagnosis is Gemini-only.
- **Forecast server path** can be blocked by Open-Meteo from Render
  egress; browser-direct fallback carries it.
- **Push:** risk alerts are not wired to push (no scheduler); VAPID
  keys + test-send are a pending user step.
- **pgvector:** provisioned 2026-12-13; end-to-end ingest/activation
  still to be confirmed via `GET /api/health`.
- **Not implemented, never claimed:** Graph RAG, fine-tuning,
  workflow automation, scraping/IoT/synthetic data.
- PWA cache can show an old version on phones until refreshed.

## Evolution of decisions

- Crop ML: model memorises dataset profiles → served as lookup, never
  fed live weather (verified experimentally, all 192 district×season
  combos returned 0 crops on averaged inputs).
- Storage: Cloudflare R2 dropped (free tier needs card) → card-free
  Backblaze B2 private bucket + presigned URLs.
- Districts: header comment claimed completeness while data held 43
  unique districts → rebuilt from source API + regression test; count
  data, never trust labels.
- web-push v4 ESM import crash → boot-the-built-server rule after
  adding server dependencies.
- Design: agriculture-green, light compact banners, documentary
  licence-verified imagery; preview + approval before any design
  change goes live.
