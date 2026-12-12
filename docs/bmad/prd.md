# PRD summary — AgroMind Climate Coach

*BMAD role: **Product Manager**. Last updated: 2026-12-13.
This is the BMAD-scoped summary; the full PRD is [`../PRD.md`](../PRD.md)
and the binding rules are [`../../PROJECT_RULES.md`](../../PROJECT_RULES.md).*

## Product principles

1. **No fabricated data, ever.** Honest empty states over plausible fakes.
2. **Provenance on every figure** — source, date, unit, confidence.
3. **Bangla-first**, full bn/en i18n parity.
4. **Honest capability claims** — only implemented features are claimed.
5. **Farmer data sovereignty** — consent, export, cascading deletion.
6. **Additive changes** — extend; never silently remove or change
   existing behaviour, routes or data shapes.

## Epics (implemented and live unless marked otherwise)

### E1 — My Crops & farm management
Per-crop cards and detail pages, care history, disease/pest risk, Smart
Alerts, AI recommendation with the disclaimer
"এটি আনুমানিক হিসাব — বাস্তব পূর্বাভাস নয়" (estimate, not a real
forecast). Farm expense–income ledger (owner writes, officer/admin
read), farm report print-to-PDF. District data: 64 districts, 495
upazilas, all-Bangla names, regression-tested.

### E2 — AI Agriculture Assistant
Agriculture-only, separate UI, synced with My Crops. 5 Quick Actions:
new crop advice, fertilizer/irrigation calculation (verified dose
tables), disease ID, weather & risk, care schedule. Gemini-backed
(production) with agentic intent routing, contextual + corrective
retrieval over a curated cited knowledge base, and a grounding
self-check; LangGraph pipeline by default, Mastra and Google ADK agent
implementations also present. An opt-in Ollama local-LLM provider runs
the same grounded prompts offline ([`../local-llm.md`](../local-llm.md));
photo diagnosis stays Gemini-only. Spec:
[`../../specs/003-ai-assistant/spec.md`](../../specs/003-ai-assistant/spec.md).

### E3 — Photo disease identification
`POST /api/assistant/diagnose` — Gemini vision constrained in code to
the verified pest/disease list; unclear photos get an honest "unclear"
result; no pesticide names or doses; disclaimer on every result. Spec:
[`../../specs/002-photo-disease-id/spec.md`](../../specs/002-photo-disease-id/spec.md).

### E4 — Weather & climate risk
NASA POWER pipeline for risk surfaces; risk types are exactly `heat`,
`heavy_rain`, `drought`, `cold_wave`. 7-day Open-Meteo forecast card
with browser-direct fallback. BMD homepage link + manually updated
warning banner. Crop stages are exactly
`sowing | vegetative | flowering | ripening | harvest`.

### E5 — Crop market ("ফসলের বাজার")
Verified, dated price snapshot from official DAM/TCB boards plus BBS
seasonality and a price-history card seeded only with real board
points; new points arrive only via approved weekly refreshes. It is a
snapshot, **not a live feed**. Spec:
[`../../specs/001-crop-market/spec.md`](../../specs/001-crop-market/spec.md).

### E6 — ML crop recommendation & yield
SPAS-Dataset-BD RandomForest served as district + season lookup of
recorded crops (never fed live weather). Yield prediction from BBS
Yearbook 2025 Table 2.1.1; paddy excluded; income only with a dated
board price for the same form. Farm NDVI chart from MODIS observations;
gaps stay gaps.

### E7 — Community, officers, admin
Community posts with verified-officer badge (live `officerApproved`
flag), officer/admin pinned posts, district-scoped search; video is
external URL only. Officer approval, user management, support reports,
AI system-status section (`GET /api/system/ai-status` is the runtime
source of truth for capability claims). Web Push for officer replies
and district officer advice (env-gated by VAPID keys, honest
unconfigured state). Government incentive information.

### E8 — Platform & integrations
MCP server (5 tools: crop_recommendations, market_prices,
weather_forecast, pest_risks, yield_estimate; Streamable HTTP at `/mcp`
plus local stdio). Env-gated storage backends — pgvector/Neon semantic
retrieval, Backblaze B2 object storage (private bucket, presigned
URLs), Upstash Redis cache — provisioned 2026-12-13; with zero env vars
set, behaviour is exactly the previous keyword-retrieval / base64-photo
/ in-memory-cache defaults ([`../storage.md`](../storage.md)).

## Non-goals (explicit)

- No live market-price feed claim (no official API exists).
- No Graph RAG, no fine-tuning claims — not implemented.
- No pesticide names/doses anywhere in AI output.
- No fabricated testimonials, history, thresholds or statistics.
- Risk alerts are not wired to push (no scheduler) — not claimed.
