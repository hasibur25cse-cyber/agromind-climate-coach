# Product Requirements Document — AgroMind Climate Coach

**Product**: AgroMind Climate Coach — a Bangla-first farming platform for
Bangladesh (final-year project).
**Live**: https://agromind-climate-coach.vercel.app (client, Vercel) ·
https://agromind-api-ngj2.onrender.com (API, Render)
**Companion docs**: `../PROJECT_RULES.md` (binding rules), `../AGENTS.md`
(agent guidance), `../specs/` (feature specifications).

## 1. Problem

Bangladeshi smallholder farmers make planting, input, pest, weather-risk,
and selling decisions with fragmented information: board prices on
government portals, weather from BMD, agronomic advice from extension
officers, and their own crop records on paper. AgroMind brings crop
records, cultivation planning, AI advice, weather-risk warnings, market
prices, and farm management into one Bangla-first platform.

## 2. Users

| Role | Who | Core needs |
| --- | --- | --- |
| `farmer` | Smallholder farmers (Bangla-first, mobile, slow rural connections) | Crop records, timely risk warnings, trustworthy advice, fair-price awareness |
| `officer` | Agriculture extension officers | See farmers in their district, answer questions, post verified advice |
| `admin` | Platform administrator (super-admin via `SUPER_ADMIN_EMAIL`) | Approve officers, moderate community, manage users/support |

## 3. Product principles

1. **No fabricated data, ever.** Honest empty states over plausible fakes.
2. **Provenance on every figure** — source, date, unit, confidence.
3. **Bangla-first**, full bn/en i18n parity.
4. **Honest capability claims** — only implemented features are claimed.
5. **Farmer data sovereignty** — consent, export, cascading deletion.

(Full text: `specs/constitution.md`.)

## 4. Features (implemented and live)

### 4.1 My Crops & farm management
Per-crop cards and detail pages, care history, disease/pest risk, Smart
Alerts, AI recommendation with the disclaimer "এটি আনুমানিক হিসাব — বাস্তব
পূর্বাভাস নয়". Farm expense–income ledger (owner writes, officer/admin
read). Farm report print-to-PDF. District/upazila data: 64 districts, 495
upazilas, all-Bangla names.

### 4.2 AI Agriculture Assistant
Agriculture-only, separate UI, synced with My Crops. 5 Quick Actions: new
crop advice, fertilizer/irrigation calculation (verified dose tables),
disease ID, weather & risk, care schedule. Gemini-backed with agentic
intent routing, contextual + corrective retrieval over a curated cited
knowledge base, and a grounding self-check.
Spec: `specs/003-ai-assistant/spec.md`.

### 4.3 Photo disease identification
`POST /api/assistant/diagnose` — Gemini vision constrained in code to the
verified pest/disease list; unclear photos get an honest unclear result;
no pesticide names or doses; disclaimer on every result.
Spec: `specs/002-photo-disease-id/spec.md`.

### 4.4 Weather & climate risk
NASA POWER pipeline for risk surfaces (risk types: `heat`, `heavy_rain`,
`drought`, `cold_wave`); 7-day Open-Meteo forecast card with browser-direct
fallback; BMD homepage link + manually updated warning banner (BMD has no
stable API). Farm NDVI chart from MODIS observations, gaps shown as gaps.

### 4.5 Crop recommendation (ML)
RandomForest trained on the public SPAS-Dataset-BD (64 districts, 73 crops,
Kharif 1 / Kharif 2 / Rabi; 99.88% exact-match on the dataset). Verified
behaviour: the model memorises dataset profiles, so recommendations are
served as a district + season lookup of recorded crops and never fed live
weather. Disclosed property: within a season the crop list is largely the
same across districts — season, not district, determines the list.

### 4.6 Crop market (ফসলের বাজার)
Verified dated snapshot from DAM/TCB official boards + BBS seasonality,
price-history chart (real dated points only), dashboard "আজকের বাজার"
card, approved weekly refresh process. Not a live feed — no official live
price API exists. Spec: `specs/001-crop-market/spec.md`.

### 4.7 Yield prediction
BBS Yearbook of Agricultural Statistics 2025, Table 2.1.1 (2024-25
kg/acre, 14 crops incl. boro/aman/aus milled rice). Paddy excluded (no
verified milling ratio); income shown only where a dated board price
exists for the same form.

### 4.8 Community & officer interaction
Community posts with verified-officer badge (live approval flag),
officer/admin pinned posts, district-scoped search, external-URL video.
Web Push notifications for officer replies and district officer advice
(env-gated VAPID; honest unconfigured state). Government incentive
information. Admin dashboard with officer approval and user management.

## 5. Non-goals

- Live/real-time market prices (no official API exists).
- Pesticide product/dose recommendations.
- General-purpose (non-agriculture) AI chat.
- Graph RAG and fine-tuning — not implemented, not claimed. (Vector
  DB/embeddings and a local-LLM provider exist as env-gated code since
  2026-12-12 but are unprovisioned; production runs keyword retrieval +
  Gemini. See `docs/storage.md`, `docs/local-llm.md`.)
- IoT sensors, scraping pipelines, synthetic training data.
- Risk-alert push scheduling (push currently covers officer interactions;
  no scheduler exists yet).

## 6. Honest limitations

- Market data is a dated snapshot refreshed weekly with human approval;
  price history starts from the first tracked board point (25 Nov 2026).
- Crop recommendation reflects the SPAS dataset's recorded profiles, not
  live conditions; season dominates district in the data.
- Photo diagnosis is bounded by the verified list's coverage and photo
  quality; it is indicative, not a laboratory diagnosis.
- Open-Meteo can block Render egress; the forecast card falls back to a
  browser-direct fetch.
- The PWA caches old versions on phones; updates may need a refresh.
- Yield figures are national BBS averages (2024-25), not farm-specific
  predictions.

## 7. Success criteria

- A farmer can register (Bangla UI), record crops, and receive grounded
  advice, risk warnings, and dated market prices without encountering a
  single fabricated figure.
- Every number in the product can be traced to a named source and date.
- Officers can be verified and visibly badged; admins can moderate.
- Builds and full test suites pass on the fetched remote tree before any
  release is declared done (verify-then-push).
