# Project Brief — AgroMind Climate Coach

*Cline Memory Bank · foundation document. Last updated: 2026-12-13.*

## What this is

A Bangla-first farming platform for Bangladeshi farmers — one platform
where a farmer stores crop information, plans cultivation, gets AI
advice, receives weather-risk warnings and does complete farm
management. Built as a final-year project; correctness and honest
claims matter as much as features.

- Live client (Vercel, client only, PWA):
  https://agromind-climate-coach.vercel.app
- Live API (Render): https://agromind-api-ngj2.onrender.com
- Users: `farmer`, `officer` (agriculture extension officer), `admin`
  (super-admin promoted via the `SUPER_ADMIN_EMAIL` env var).

## Core requirements

1. **No fabricated data, ever** — no invented prices, yields,
   thresholds, testimonials, history or statistics, in code, seed data,
   UI or docs. Unavailable data = honest empty state. Every figure
   carries source, date, unit and confidence where applicable.
2. **Bangla-first** with full bn/en i18n parity; no hardcoded UI
   strings; no English/mixed text in Bangla fields.
3. **Grounded AI** — answers only from verified, cited knowledge
   chunks; ungrounded output rejected to a source-only fallback; no
   pesticide names or doses anywhere.
4. **Honest capability claims** — claim only what is implemented.
   Graph RAG and fine-tuning are NOT implemented; never claim them.
5. **Additive changes** — extend, never silently remove or change
   existing behaviour, routes or data shapes.
6. **Env-gated integrations degrade honestly** — unconfigured means a
   clear "not configured" state, never a fake success.
7. **Verify-then-push** — build + tests green, remote tree
   independently verified, live deployment checked before declaring
   done.

## Scope (live)

My Crops + care history + Smart Alerts · AI Agriculture Assistant
(5 Quick Actions, LangGraph pipeline, Gemini production / Ollama
opt-in local) · photo disease ID (Gemini vision, verified-list
constrained) · NASA POWER weather-risk (`heat`, `heavy_rain`,
`drought`, `cold_wave`) + 7-day Open-Meteo forecast · crop market
(verified dated DAM/TCB snapshot, not live) · ML crop recommendation
(SPAS-Dataset-BD lookup) · BBS yield prediction · MODIS NDVI chart ·
community with verified-officer badge · expense–income ledger · Web
Push · farm report print-to-PDF · MCP server (5 tools) · admin
dashboard + AI system status.

Binding rules: `../PROJECT_RULES.md`. Agent guidance: `../AGENTS.md`.
Full PRD: `../docs/PRD.md`. BMAD docs: `../docs/bmad/`.
