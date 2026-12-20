# Stories — AgroMind Climate Coach

*BMAD role: **Scrum Master / Developer**. Last updated: 2026-12-13.
Stories trace to the epics in [`prd.md`](./prd.md). Status reflects the
real shipped state; nothing below is claimed done unless it is live and
verified.*

## E1 — My Crops & farm management

- **S1.1** As a farmer, I can add a crop with district/upazila, stage
  (`sowing|vegetative|flowering|ripening|harvest`) and dates, and see
  per-crop cards. *Acceptance:* 64 districts / 503 upazilas selectable,
  all-Bangla names; regression test asserts the counts. **Done, live.**
- **S1.2** As a farmer, I see care history, disease/pest risk and Smart
  Alerts on the crop detail page, with the estimate disclaimer.
  **Done, live.**
- **S1.3** As a farmer, I keep an expense–income ledger; officers/admin
  can read but not write it. **Done, live.**
- **S1.4** As a farmer, I can print a farm report to PDF. **Done, live.**

## E2 — AI Agriculture Assistant

- **S2.1** As a farmer, I ask agriculture questions and get Bangla
  answers grounded in verified, cited chunks; ungrounded output is
  rejected to a source-only fallback. *Acceptance:* answers cite real
  chunk indexes; grounding self-check runs on every reply. **Done, live**
  (LangGraph pipeline default; Mastra + Google ADK implementations
  present).
- **S2.2** As a farmer, I use 5 Quick Actions (new crop advice,
  fertilizer/irrigation calculation from verified dose tables, disease
  ID, weather & risk, care schedule), synced with My Crops. **Done, live.**
- **S2.3** As an operator without internet/API key, I run the assistant
  on a local Ollama model with the same grounding rules; photo
  diagnosis honestly reports `vision_not_supported_by_provider`.
  *Acceptance:* benchmarked models documented with verbatim answers in
  [`../local-llm-benchmark.md`](../local-llm-benchmark.md) — Qwen 2.5 3B
  and Gemma 2 2B (2026-12-12), Llama 3.2 3B and Phi-3-mini (2026-12-13).
  **Done; production stays Gemini.**

## E3 — Photo disease identification

- **S3.1** As a farmer, I upload a leaf photo and get a diagnosis
  constrained in code to the verified pest/disease list, an honest
  "unclear" for unclear photos, no pesticide names/doses, and a
  disclaimer. **Done, live** (Gemini vision).

## E4 — Weather & climate risk

- **S4.1** As a farmer, I see risk warnings for exactly `heat`,
  `heavy_rain`, `drought`, `cold_wave` from the NASA POWER pipeline.
  **Done, live.**
- **S4.2** As a farmer, I see a 7-day Open-Meteo forecast; if the server
  path is blocked, the browser-direct fallback serves it. **Done, live.**
- **S4.3** As a farmer, I can reach BMD via homepage link and see a
  manually updated warning banner when one is set (empty = hidden).
  **Done, live.**

## E5 — Crop market

- **S5.1** As a farmer, I see dated DAM/TCB board prices with source,
  date, unit and market level, labelled as the latest government board,
  not live. **Done, live.**
- **S5.2** As a farmer, I see a price-history card whose points come
  only from real board snapshots appended via approved weekly
  refreshes. **Done, live** (seeded with one real DAM Dhaka-board point,
  25 Nov 2026, per priced crop).

## E6 — ML recommendation & yield

- **S6.1** As a farmer, I get crop recommendations for my district +
  season from recorded SPAS-Dataset-BD data; the UI honestly notes
  season determines the list. *Acceptance:* model never fed live
  weather; `#REF!`-style dataset defects filtered and regression-tested.
  **Done, live.**
- **S6.2** As a farmer, I estimate yield from BBS Yearbook 2025
  Table 2.1.1 (paddy excluded); income only with a dated board price
  for the same form. **Done, live.**
- **S6.3** As a farmer, I see my farm NDVI chart from MODIS
  observations, gaps left as gaps. **Done, live.**

## E7 — Community, officers, admin

- **S7.1** As a farmer, I post in the community; verified officers show
  a badge from the live `officerApproved` flag; officer/admin posts can
  be pinned; search is district-scoped. **Done, live.**
- **S7.2** As an admin, I approve officers, moderate community, manage
  users/support, and see AI system status. **Done, live.**
- **S7.3** As a farmer, I get Web Push for officer replies and district
  officer advice when VAPID keys are configured; otherwise Settings
  shows an honest unconfigured state. **Done, live** (risk alerts are
  not wired to push — no scheduler; not claimed).

## E8 — Platform & integrations

- **S8.1** As an external agent, I call AgroMind tools over MCP
  (crop_recommendations, market_prices, weather_forecast, pest_risks,
  yield_estimate) via Streamable HTTP or local stdio. **Done, live.**
- **S8.2** As an operator, I enable pgvector/Neon semantic retrieval,
  Backblaze B2 photo storage and Upstash Redis cache purely by setting
  env vars; with none set, behaviour is unchanged. Backends
  provisioned 2026-12-13. **Done** (see [`../storage.md`](../storage.md)).
- **S8.3** As a developer, every change ships additively: build + tests
  green, remote tree independently verified, live deployment checked
  before declaring done. **Standing practice.**
