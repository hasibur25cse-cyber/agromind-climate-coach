# Roadmap — AgroMind Climate Coach

**As of:** 2026-11-16
**Scope:** honest next steps after the local hardening and Part 3 visual-redesign pass. Dates are targets, not claims.

---

## 1. Current Baseline

### Working and verified locally

- NASA POWER daily weather ingestion with 6-hour cache and stale labelling.
- Four risk types: `heat`, `heavy_rain`, `drought`, `cold_wave`; versioned rules and citations.
- Verified retrieval over 18 sources / 48 chunks (46 verified, 2 needs_verification), including a general-stage cold-wave passage, rotation/water-need rows, and BARC FRG 2024 dose support.
- Grounded advice with `source_fallback`, confidence downgrade, and explicit `409` states for `NO_ACTIVE_RISK` and `NO_VERIFIED_KNOWLEDGE`.
- Crop Rotation Intelligence: verified rotation options, FAO-56 water budgets, real NASA POWER 1981→yesterday history, optional MODIS NDVI, multi-year stress tests, evidence/provenance cards, explicit data gaps, and JSON export. See `docs/ROTATION_INTELLIGENCE.md`.
- Fertilizer Compatibility & Safety: verified pair/application rules, explicit `unknown` fallback, betel-leaf guidance from AIS/BAMIS, field-condition cautions, source quotes, local-verification risk labels, optional structured soil tests, a manual LCC interpretation tool, and audit visibility. See `docs/FERTILIZER_SAFETY.md`.
- Rotation Part 2: four-axis scorecard, hypothetical rainfall/temperature scenario endpoint with no persistence, NDVI observation chart with a satellite-vs-ground explainer, and bilingual local-verification reminders. See `docs/ROTATION_INTELLIGENCE.md`.
- Back-test, impact ledger, farmer/officer/admin roles, officer approval, knowledge admin.
- Real `/admin` dashboard: platform stats, system health, pending-officer approval, user management, and a paginated audit feed backed by admin-only APIs.
- Farmer data export and account deletion.
- Public `/about-ai` methodology page, rule table, confidence formula, source list, and explicit not-do list.
- PWA installability with PNG 192/512 + maskable icons, service worker `agromind-shell-v4`, and a cached `/offline` shell.
- Self-hosted subsetted fonts (`@fontsource`) with no Google Fonts runtime request.
- Part 3 premium visual system: unified green/clay/sky tokens, premium cards/buttons/tabs, redesigned landing, farmer dashboards, rotation/fertilizer tabs, and officer/admin views. Motion remains CSS-only and respects `prefers-reduced-motion`.
- Advice actions render immediately with reserved space and a CSS opacity/transform fade; the TTS status line reserves its height.
- Hardened CORS/env handling, request logging without headers/cookies, and `.env` ignore rules.
- Production server smoke test: `/api/health` returns `200` and MongoDB connected; the same process serves `client/dist` with SPA fallback.
- `npm run lint`, `npm test` (207 tests), and production builds pass locally.

### Measured weak points

All Lighthouse numbers below are **median-of-3 simulated mobile runs** against the same local production server, with the same auth cookies and seeded data. They replace the older single-run numbers (72/95/88/60), which came from a different setup and must not be compared directly.

| Area | Baseline | After Part 3 | Target |
| :--- | :--- | :--- | :--- |
| Landing mobile performance | 62 | **64** | ≥ 80 |
| Dashboard mobile performance | 70 | **69** | ≥ 80 |
| Advice mobile performance | 63 | **69** | ≥ 80 |
| Rotation mobile performance | 65 | **68** | ≥ 80 |
| Fertilizer mobile performance | 67 | **68** | ≥ 80 |
| Admin mobile performance | 62 | **71** | ≥ 80 |
| Admin accessibility | 94 | **100** | 100 |
| Admin CLS | 0.200 | **0.001** | < 0.1 |
| Landing CLS | 0.001 | **0.018** | < 0.1 |
| Advice CLS | 0.0001 | **0.0001** | < 0.1 |
| Dependency audit | 6 remaining (3 moderate, 1 high, 2 critical) | unchanged | 0 high/critical |
| Deployment | Not deployed, no URL | unchanged | Public HTTPS URL |

All six pages score 100 accessibility, 100 best practices, and 100 SEO except the authenticated advice, rotation, and fertilizer routes at **63 SEO**. Every performance score remains below the ≥80 target. The average rose from 64.8 to 68.2, with the largest gain on admin (+9) after reserving stable skeleton space and fixing its heading order. The dashboard result (70 → 69) and landing/farm LCP variation are within run-to-run noise, not claimed as improvements.

Evidence: `docs/lighthouse-{landing,dashboard,advice,rotation,fertilizer,admin}-mobile.report.{json,html}` and the machine-readable medians in `docs/lighthouse-mobile-median3-summary.json`. The HTML files are generated from the representative JSON runs.

---

## 2. Immediate Release Blockers

These are release blockers for a credible demo.

1. **Deploy to a real public HTTPS URL.**
   - Follow `docs/DEPLOYMENT.md`.
   - Provision MongoDB Atlas with a least-privilege user and restricted network access.
   - Set `CLIENT_URL` to the public origin; keep secure cookies enabled.
   - Run the full production smoke test, including a real farm and cleanup.

2. **Stabilize performance.**
   - ~~Self-host or subset the Bangla and Latin fonts.~~ Done: Fontsource subsets are bundled and Google Fonts is no longer requested.
   - ~~Reduce advice-page layout shift by reserving space for generated advice, citations, and feedback.~~ Done: actions render immediately and the median advice CLS is **0.0001**.
   - ~~Re-run mobile Lighthouse three times per route and record the median.~~ Done: all six page medians and reports are recorded below; every performance score is still below 80.
   - Reduce authenticated first-paint cost on admin/advice/rotation/fertilizer; the admin dashboard is now 71 (up from 62), but its queries still delay first paint.
   - Keep `content-visibility` on below-fold landing sections; verify anchors and find-in-page behavior.

3. **Close the audit high/critical findings safely.**
   - Upgrade `vitest` to the fixed major, then run the full suite.
   - Upgrade `zod` to the fixed major, then re-run API validation tests.
   - Upgrade `react-router-dom` and `tailwindcss` only with a regression pass; these are breaking majors.
   - Re-run `npm audit` and document any residual advisory with a reachability rationale.

4. **Verify the cold-wave fix in the deployed environment.**
   - Confirm the seeded database contains 48 chunks (46 verified, 2 needs_verification), the BARC source, and the general cold-wave chunk.
   - Create a farm with `crop.stage` unset, simulate or select a valid cold-wave snapshot in a non-production test database, and confirm retrieval succeeds.
   - Do not fake a live risk in production; use the test database for this check.

5. **Mobile/device QA.**
   - Test on a real Android device: registration, farm creation, risk refresh, advice, TTS fallback, offline shell, and install prompt.
   - Confirm Bangla rendering and numeric formatting.
   - Test with a device that has no Bangla TTS voice and confirm the disabled state and explanation.

6. **Documentation and demo assets.**
   - ~~Refresh screenshots after the methodology links and PWA icon changes.~~ Done: admin dashboard/users screenshots added under `docs/screenshots/`.
   - ~~Add Rotation tab screenshots at 360px and 1280px.~~ Done: `docs/screenshots/farmer-rotation-360.png` and `farmer-rotation-1280.png`. Link `docs/ROTATION_INTELLIGENCE.md` from the demo script.
   - ~~Recapture all public/authenticated pages and Part 3 component crops after the visual redesign.~~ Done: 18 pages at 1280/360 plus rotation scorecard/scenario/NDVI and fertilizer LCC crops.
   - Update `docs/ASSUMPTIONS.md` with the deployed URL and final verification evidence.
   - Keep the fertilizer verification limits visible: the betel-specific "immature manure prohibition" and "urea in heavy rain" wording remain unverified and must not be added without an official source. See `docs/FERTILIZER_SAFETY.md`.
   - Prepare a short demo script that shows: weather → risk → advice → citation → feedback → back-test/impact → rotation suggestion/evaluation; then `/admin` and `/about-ai`.

---

## 3. Before the 26 December Finals

1. **Cyclone/wind risk — only with verified inputs.**
   - Do not add a cyclone risk type until a citable threshold and a farm-level exposure model are sourced and reviewed.
   - Candidate inputs must be real (for example, official BMD warnings and a documented exposure rule). A map overlay alone is not a risk rule.
   - Add tests and a rule version bump before exposing it in the UI.

2. **Stronger cold-wave and stage coverage.**
   - Add verified stage-specific thresholds where sources support them.
   - Expand retrieval coverage for other stage/risk combinations that currently return `NO_VERIFIED_KNOWLEDGE`.
   - Keep the general cold-wave chunk as a fallback, not a substitute for stage-specific guidance.

3. **Knowledge base and rotation growth.**
   - Add verified sources for additional crops and regions only after review.
   - Keep the 18-source / 48-chunk counts accurate in the UI and docs (46 verified, 2 needs_verification).
   - Source a verified Bangladesh-specific mustard water-need coefficient before making mustard selectable.
   - Add district-specific rotation-fit sources before claiming geographic suitability.
   - Add a retrieval evaluation set with Bangla queries and measure citation correctness.

4. **Offline and privacy decision.**
   - Current behavior: offline shows the cached app shell/offline page; authenticated API data is not cached.
   - If offline farm data is required, design an explicit encrypted, user-controlled cache with expiry and a clear privacy notice. Do not silently cache PII in the service worker.

5. **Performance and resilience.**
   - Target ≥ 80 mobile performance on landing, dashboard, advice, rotation, fertilizer, and admin.
   - Reduce authenticated first-paint cost from the concurrent admin/advice/rotation/fertilizer queries (admin is currently 71 mobile performance).
   - Add request timeouts and friendly retry states for NASA POWER and LLM failures.
   - Load-test the API with realistic officer dashboards and farm lists.
   - Test MongoDB failover/restart behavior and graceful shutdown.

6. **Security and operations.**
   - ~~Tune and verify the default Helmet Content-Security-Policy against self-hosted fonts, Leaflet tiles, NASA POWER, and the API.~~ Done: `script-src 'self'` with an external theme bootstrap, OSM tile origins in `img-src`, and `upgrade-insecure-requests` only for HTTPS `CLIENT_URL`; verified in a production browser run.
   - Run a dependency and secret scan in CI.
   - Add uptime monitoring and an alert for `/api/health`.
   - Test backup and restore, and document recovery time.

7. **Accessibility and localization QA.**
   - Keyboard and screen-reader pass on the farm tabs, modals, and admin forms.
   - Verify Bengali numerals, dates, and confidence labels across screens.
   - Keep `prefers-reduced-motion` behavior covered.

---

## 4. Explicit Non-Goals for Now

- No fabricated cyclone thresholds or exposure scores.
- No unsourced pesticide, fertilizer, or water-volume prescriptions.
- No simulated farmer outcomes, yields, money, or water savings.
- No rotation yield/income prediction, district suitability claim, or mustard option until a verified water-need coefficient exists.
- No Haor Clock or Salinity Shield implementation until verified thresholds and exposure models exist.
- No caching of personal farm data in the service worker without a privacy design.
- No claim of deployment until a public URL passes the smoke test.
- No “AI confidence” that is disconnected from retrieval completeness, recency, and spatial resolution.

---

## 5. Definition of Done for the Finals

- Public HTTPS URL with the production build and seeded database.
- `/api/health` healthy; no high/critical audit findings without a documented exception.
- Mobile Lighthouse median ≥ 80 performance and 100 accessibility on landing, dashboard, advice, rotation, fertilizer, and admin.
- Cold-wave stage-unset retrieval verified in a test database.
- `/about-ai` content matches the deployed rules, chunk count, and source list.
- A real farmer can register, create a farm, receive cited advice when a risk is active, give feedback, export data, and delete the account.
- Offline shell verified; privacy behavior documented.
- Final report includes real screenshots, scores, audit output, deployment URL, and known limitations.
