# AgroMind Climate Coach — Submission Package

> Bangla-first climate-risk advisory for farmers and extension officers in Bangladesh.
> Operating principle: **Risk → Action → Proof**.

---

## 1. Problem Definition

Bangladesh is one of the most climate-vulnerable countries in the world. Farmers face erratic heat, heavy rain, drought, and cold spells during critical crop stages, while much available advice is generic, untraceable, or not in Bangla. Extension officers need a fast, honest view of which farms and areas are actually at risk.

**Target users**

- **Farmers** — the primary users. They need location-specific, plain-Bangla guidance on a low-bandwidth phone, with a clear source and confidence label.
- **Extension officers** — need district/upazila risk overviews and farm-level detail without inventing missing data.
- **Administrators** — curate and verify the agronomic knowledge base and approve officer accounts.

**Real-world need:** connect real meteorological data to grounded farming decisions, and be explicit when the evidence is missing. The platform does not guess, does not fabricate outcomes, and does not replace an extension officer. (Grounded in `README.md` and `PROJECT_RULES.md`.)

---

## 2. AI Architecture

**Inputs**

- **NASA POWER** daily Agroclimatology point data: `T2M_MAX`, `T2M_MIN`, `PRECTOTCORR`, `RH2M` (`server/src/services/nasaPower.ts`).
- **Knowledge base**: 18 sources and 48 chunks (46 verified, 2 needs_verification), including rice advisory chunks, rotation options, FAO-56 water-need coefficients, and BARC FRG 2024 fertilizer dosage, with publisher URLs (`server/src/data/knowledgeSeed.ts`, `docs/KNOWLEDGE_BASE.md`).
- **Verified risk rules**: versioned `1.0.0` rules for heat, heavy rain, drought, and cold wave (`server/src/risk/riskRules.v1.json`, `server/src/risk/engine.ts`).

**Models and pipelines**

- **Risk-rule engine** — deterministic, versioned rules. Each result records the rule id, rule version, inputs, sources, and a confidence label. `unknown` is a real state and is never converted to `low`.
- **Retrieval-then-generation advisory pipeline** — `server/src/services/retrieval.ts` selects only verified chunks matching crop, risk type, and stage; `server/src/services/llm.ts` asks the language model for actions that cite a `chunkIndex`; `server/src/services/advisor.ts` validates traceability. If the model is unavailable or its draft cannot be traced, the verified chunk text is stored verbatim, the provider is marked `source_fallback`, and confidence is downgraded one level.

**Outputs**

- **RiskSnapshot** — risk level, score, explanation, inputs, provenance, confidence.
- **AdviceRecord** — cited actions, "why this advice", confidence, officer escalation.
- **BacktestRun** — historical replay over real weather; only moderate/high alerts.
- **Impact ledger** — real advice served, real farmer feedback, and audit events. No money, yield, or water savings are estimated.

```mermaid
flowchart LR
  NASA[NASA POWER daily AG API] --> WX[Weather ingestion + 6h cache]
  RULES[Verified rules v1.0.0] --> ENGINE[Risk Engine]
  WX --> ENGINE
  ENGINE --> RISK[(RiskSnapshot)]

  RISK --> RET[Verified retrieval]
  KB[(Knowledge Base<br/>18 sources / 48 chunks)] --> RET
  RET --> GEN[LLM generation + trace validation]
  GEN -->|traceable draft| ADV[(AdviceRecord)]
  GEN -->|unavailable / untraceable| FALLBACK[source_fallback<br/>verified chunk text]
  FALLBACK --> ADV

  RISK --> BT[Back-test engine]
  BT --> APP[Farmer PWA]
  RISK --> APP
  ADV --> APP
  ADV --> LEDGER[(Impact ledger<br/>AuditLog + feedback)]
  LEDGER --> APP
  RISK --> OFF[Officer dashboard]
  ADV --> OFF
```

---

## 3. Data & Sovereignty Strategy

**Real data sources and real limitations**

- Weather comes from the NASA POWER daily point API. NASA POWER is a **reanalysis/gridded product, not an on-farm weather station**; its grid is tens of kilometres wide, so results are a location proxy (`docs/RISK_RULES.md`).
- Coordinates are rounded to two decimal places for the cache key (about **1.1 km cache resolution** — this is not NASA's spatial resolution). Cache lifetime is 6 hours; a stale cache is reused only with a visible `stale` label.
- A day is complete only when maximum temperature, minimum temperature, and precipitation are all present. NASA fill values become `null`, never zero. Current risk is evaluated at the latest complete NASA day.
- Rule limitations are documented: the heat threshold comes from a controlled experiment and uses gridded air temperature, not canopy temperature; heavy rain does not model drainage or standing water; cold wave applies a wide-area BMD classification to a grid cell; drought is a **meteorological dry-spell proxy**, not soil moisture. Cyclone/wind is not implemented because no verified threshold and exposure model has been sourced.

**Consent flow**

- Registration is rejected unless `consent.dataProcessing` is `true`. The accepted timestamp is stored with the user.
- Farm coordinates and details are only processed after that explicit consent.

**Data export and deletion**

- `GET /api/me/data-export` returns a complete JSON archive of profile, farms, risk snapshots, advice, feedback, and back-tests.
- `DELETE /api/me` deletes the account and cascades to the associated records.

**What is never cached offline**

- The service worker caches the app shell (`/`, `/offline`, icons, manifest) and hashed static assets only.
- Authenticated API responses are **not** cached. Offline therefore shows the app shell, not stale farmer data. This is deliberate: silently caching personal farm data in the service worker would weaken data sovereignty (`docs/DEPLOYMENT.md`, `client/public/sw.js`).

---

## 4. Demo

**Demo URL:** local demo, see `docs/DEPLOYMENT.md` (no public URL exists yet).

A viewer sees these real screens in order (all in `docs/screenshots/`):

1. **Landing** — Part 3 premium redesign with a Bangla-first hero and Risk → Action → Proof framing (`landing-1280.png`, `landing-360.png`).
2. **Onboarding** — the farm wizard collects location, crop, stage, soil, and water source (`farmer-farm-new-1280.png`).
3. **Risk** — per-risk cards with level, inputs, source, timestamp, and confidence (`farmer-risk-1280.png`).
4. **Advice with citations** — numbered Bangla actions, each with a source link, plus "why this advice" and confidence (`farmer-advice-1280.png`, `farmer-advice-360.png`). The tab now has three sub-tabs: **Officer Advice** (audited officer-only composer), **Automated Analysis** (the cited advice, advisor Q&A, feedback, and history), and **My Notes** (owner-only private notes).
5. **Back-test** — a real historical replay of the farm's weather (`farmer-backtest-1280.png`).
6. **Impact** — advice count, feedback summary, and recent audit events (`farmer-impact-1280.png`).
7. **Rotation Part 2** — four-axis scorecard, a hypothetical rainfall/temperature run labelled “not a forecast”, and real MODIS NDVI observations with the satellite-vs-ground explainer (`rotation-scorecard-1280.png`, `rotation-scenario-1280.png`, `rotation-ndvi-1280.png`).
8. **Fertilizer safety and soil test** — optional structured soil test in the farm dialog, manual Leaf Colour Chart interpretation with the no-dose disclaimer, the FRG 2024 dose panel, and the free-text product fallback (`soil-test-dialog-filled-1280.png`, `fertilizer-lcc-1280.png`, `farmer-fertilizer-1280.png`).
9. **Officer dashboard** — district/upazila risk overview and farm map (`officer-dashboard-1280.png`). Officer district matching now normalizes English case/whitespace and Bangla names, so a `khulna` or `খুলনা` officer sees canonical `Khulna` farms.
10. **Admin** — platform stats, system health, pending-officer approval, users, audit feed, and verified knowledge sources/chunks (`admin-dashboard-1280.png`, `admin-knowledge-1280.png`, `admin-users-1280.png`).

The public **`/about-ai`** page is the transparency stop: method, rule table, confidence formula, sources, and the explicit not-do list (`about-ai-1280.png`). All main pages and component crops were recaptured at 1280/360 after the Part 3 redesign.

---

## 5. Scalability Roadmap

**Near term (before the preliminary):** deploy to a public HTTPS URL with a seeded database and run the full production smoke test; stabilise performance (median-of-3 mobile scores are now 64 landing, 69 dashboard, 69 advice, 68 rotation, 68 fertilizer, 71 admin; all accessibility scores are 100, but every performance score is still below 80); close audit high/critical findings safely; verify the cold-wave stage-unset retrieval in a test database; run real-device QA on Android; refresh the demo script. These are release blockers for a credible demo (`docs/ROADMAP.md`, `docs/ASSUMPTIONS.md`).

**Longer term (before the finals):** add cyclone/wind risk **only** with a citable threshold and a farm-level exposure model; strengthen cold-wave and stage-specific coverage; grow the verified knowledge base and add a Bangla retrieval evaluation set that measures citation correctness; design any offline farm-data cache as explicit, encrypted, user-controlled, and time-limited; improve resilience with request timeouts, retries, load tests, and MongoDB failover checks; add CSP, CI dependency/secret scans, uptime monitoring, and backup/restore tests; complete keyboard, screen-reader, Bengali-numeral, and reduced-motion QA.

**Explicit non-goals for now:** no fabricated cyclone thresholds or exposure scores; no unsourced pesticide, fertiliser, or water-volume prescriptions; no simulated farmer outcomes, yields, money, or water savings; no silent caching of personal farm data; no deployment claim until a public URL passes the smoke test; no "AI confidence" disconnected from completeness, recency, and spatial resolution.

---

## 6. Ethical Safeguards

- **Verified-only knowledge base.** Advice retrieves only chunks marked `verified` whose parent source is also verified and has a resolvable URL. Unverified chunks stay `needs_verification` and are never shown to farmers.
- **`source_fallback` instead of hallucination.** If the LLM is unavailable, or its draft cannot be traced to the supplied chunks, the API stores the verified source text verbatim, marks the provider `source_fallback`, and lowers confidence.
- **Explicit confidence labels.** Every risk and recommendation carries `low`, `moderate`, or `high`, computed from completeness, recency, and spatial resolution. A stale cache subtracts 0.1 and caps confidence at moderate. The score is an ordinal display value, not a probability.
- **Honest unavailable states.** `409 NO_ACTIVE_RISK` is returned when no moderate/high risk is active; `409 NO_VERIFIED_KNOWLEDGE` is returned when no verified source matches. An `unknown` risk is never shown as `low`. Farms without a snapshot stay `unknown` on officer views.
- **Consent and data control.** Registration requires explicit `dataProcessing` consent. Farmers can export all their data and delete their account with a cascade.
- **What we explicitly will not do** (from `/about-ai`):
  - Claim insurance payouts, government benefits, or financial support.
  - Guarantee yield, income, or water savings.
  - Replace an extension officer's field visit or professional judgement.
  - Give unverified advice, fertiliser or pesticide doses, or disease diagnoses.
  - Provide cyclone/wind risk yet — no verified threshold and local exposure model has been sourced.

No fabricated farmers, testimonials, outcomes, yields, money, or water figures are stored or displayed anywhere in the product.
