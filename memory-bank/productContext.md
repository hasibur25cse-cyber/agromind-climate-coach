# Product Context — AgroMind Climate Coach

*Cline Memory Bank. Last updated: 2026-12-13.*

## Why this exists

Bangladeshi smallholder farmers decide planting, inputs, pest control,
weather risk and selling from fragmented sources: DAM/TCB board prices
on government portals, BMD weather, extension-officer advice, paper
crop records. AgroMind joins these into one Bangla-first platform that
works on low-end Android phones over slow rural connections.

## Problems it solves

- **Crop records on paper** → My Crops cards, detail pages, care
  history, expense–income ledger, print-to-PDF farm report.
- **Advice without provenance** → AI assistant grounded in a curated,
  cited knowledge base; every answer cites verified chunks or falls
  back to source-only; fertilizer/irrigation from verified dose tables.
- **Price guesswork** → verified, dated DAM/TCB board snapshot with
  source/date/unit/market level, BBS seasonality, and a price-history
  card built only from real board points. Explicitly **not** a live
  feed — no official live price API exists.
- **Weather surprises** → NASA POWER risk pipeline (exactly `heat`,
  `heavy_rain`, `drought`, `cold_wave`), 7-day Open-Meteo forecast,
  BMD link + manually updated warning banner (BMD has no stable API).
- **Which crop, what yield** → SPAS-Dataset-BD district+season lookup
  (the RandomForest memorises profiles; never fed live weather) and
  BBS Yearbook 2025 yield tables (paddy excluded, no verified milling
  ratio).
- **Officer access** → community with verified-officer badge, pinned
  officer/admin posts, district-scoped search, Web Push for officer
  replies and district advice.

## How it should feel

- Bangla by default, simple language, 44px touch targets, light
  compact page banners, agriculture-green theme matched across farmer,
  officer and admin inner pages; pre-login landing is a single page.
- Documentary Bangladeshi farming imagery (licence-verified, credited);
  restrained greens; no AI-gradient/glow look — must not look
  obviously AI-generated.
- Detailed blocks collapsed by default behind one clickable header
  (app-wide rule), so pages stay scannable on small phones.
- Estimates labelled as estimates: "এটি আনুমানিক হিসাব — বাস্তব
  পূর্বাভাস নয়".

## User experience goals

1. A farmer trusts every number because its source and date are shown.
2. When data or a service is unavailable, the app says so plainly
   instead of inventing an answer.
3. Officers see their district's farmers and can answer visibly as
   verified officers.
4. Admins can approve officers, moderate, and see true AI system
   status (`GET /api/system/ai-status`).
