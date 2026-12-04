# ASSUMPTIONS.md - AgroMind Climate Coach

This document details the engineering, agronomic, data provenance, and architectural assumptions established for the foundation of **AgroMind Climate Coach**.

---

## 1. Domain & Agronomic Assumptions

1. **Geographic Coverage & Administrative Hierarchy:**
   - Primary scope is Bangladesh (8 Divisions, 64 Districts, ~495 Upazilas).
   - District and Upazila administrative lists are sourced from official Bangladesh government administrative hierarchies (BBS / National Web Portal). Centroids and bounds are derived from open administrative geo-data.
   - Farm coordinates are stored as GeoJSON `Point` (`[longitude, latitude]`) with MongoDB `2dsphere` spatial indexing.

2. **Climate Data Sourcing (NASA POWER):**
   - The default weather provider is the **NASA POWER API** (`https://power.larc.nasa.gov/api`), specifically the Agroclimatology (AG) daily time series.
   - Core weather variables:
     - `T2M_MAX`: Daily maximum temperature (°C)
     - `T2M_MIN`: Daily minimum temperature (°C)
     - `PRECTOTCORR`: Daily precipitation corrected (mm/day)
     - `RH2M`: Relative humidity at 2 meters (%)
   - Spatial caching: Coordinates are rounded to 2 decimal places (~1.1 km resolution) to form the cache key (`locationKey`) in `WeatherCache`.

3. **Agronomic Knowledge Base & Grounding (RAG):**
   - Agronomic advice MUST be grounded in verified research from national and international research bodies:
     - BRRI (Bangladesh Rice Research Institute)
     - BARI (Bangladesh Agricultural Research Institute)
     - DAE (Department of Agricultural Extension)
     - BMD (Bangladesh Meteorological Department)
     - IRRI / CIMMYT / FAO
   - Chunks are categorized as either `"verified"` or `"needs_verification"`. Queries by farmers filter exclusively for `status: "verified"`.
   - Advice outputs must contain explicit citations (`sourceChunk`, `sourceUrl`), confidence levels (`low`, `moderate`, `high`), and a plain-language Bangla explanation ("why this advice").

4. **Risk Engine & Rule Grounding:**
   - Climate risks evaluated with verified rules: `heat`, `heavy_rain`, `drought`, `cold_wave`. Cyclone/wind is not implemented because no verified threshold and exposure model has been sourced.
   - Verified rules live in `server/src/risk/riskRules.v1.json` (version `1.0.0`) and each carries at least one citable source. The full rule set and limitations are documented in `docs/RISK_RULES.md`.
   - Risk levels are `low`, `moderate`, `high`, or `unknown`. An `unknown` level uses a `null` score and a Bangla reason; it is never converted to `low`.
   - A risk snapshot records the rule version, rule id, retrieval time, NASA POWER source URL and rule citations. Confidence is computed from completeness, recency and spatial resolution, with a cap for stale cache.
   - The current assessment window is the last 45 days ending today UTC, evaluated at the latest complete NASA POWER day. Back-tests evaluate at most 366 days ending before today and fetch a 30-day warm-up.
   - Weather responses are cached for 6 hours. A stale real cache may be reused only when explicitly labelled `cacheStatus: "stale"`; fill values from NASA POWER are treated as missing, never as zero.

5. **Proof Engine (Back-test & Impact Ledger):**
   - The back-test engine replays actual historical weather data for a farm's geo-coordinates and crop timeline to evaluate historical alert triggers.
   - The impact ledger only records verified events: actual advice records served and direct farmer feedback (`followed: "yes" | "no" | "partly"`). Never simulated metrics.

6. **Crop Rotation Intelligence:**
   - Rotation plans and evaluations are a support tool, not a decision. Every Rotation screen shows a persistent Bangla disclaimer and its English translation.
   - Crop water needs use only FAO-56 Table 12 single Kc values for rice, spring wheat, lentil, mungbean and potato. Mustard is `needs_verification` and not selectable because no verified Bangladesh-specific Kc was found; rapeseed/canola is not substituted.
   - Rotation options are seeded only from verified research/extension sources. The baseline is Boro–Fallow–T. Aman. The potato option omits T. Aus because its monthly window overlaps adjacent crops (`T_AUS_OMITTED_OVERLAP`).
   - NASA POWER daily history starts at the earliest verified date, **1981-01-01**, and is fetched in approximately ten-year chunks. Fill values are treated as missing. MODIS MOD13Q1 NDVI is optional and degrades to `available: false` without fabricating values.
   - ETo is Hargreaves-Samani from real Tmax/Tmin and latitude, not NASA POWER `EVPTRNS` (which is actual ET). The monthly water budget uses modeled Kc stage proportions (25% initial, 25% development, 30% mid-season, 20% late) and a 50 mm long-term mean monthly rainfall gap threshold. Both are documented model assumptions.
   - Historical stress testing replays the verified risk rules over complete crop-years only. Rice flowering heat uses the middle 20% of the modeled season because exact flowering dates are not farmer-provided. `yearsEvaluated` counts crop-years, not calendar years.
   - Reliability is `0.7 × heldRatio + 0.3 × waterCoverage`. `waterCoverage` is the **minimum per-crop coverage** (worst crop), not an aggregate rainfall/need ratio, so a monsoon crop cannot hide a dry-season deficit; confidence is separate and is never upgraded by assumptions. Fewer than five evaluated crop-years forces `low` reliability and `INSUFFICIENT_HISTORY`.
   - Suggestion ranking weights are documented assumptions, not verified agronomy, and every alternative carries an `assumption` evidence card. The baseline is always returned.
   - The module does not predict yield, income, water savings or farmer outcomes, and does not recommend fertilizer, pesticide or variety doses. Haor Clock and Salinity Shield are roadmap placeholders only.

7. **Fertilizer Compatibility & Safety:**
   - The module checks mixing and application compatibility only. It never selects a fertilizer, calculates a dose, or returns an application rate.
   - Every pair, application caution and crop-guidance item is backed by a static, code-reviewed rule with a source URL, retrieval date and verbatim quote. A pair with no rule is `unknown`, never `compatible`.
   - Rule version `1.1.0` adds betel-leaf guidance from official AIS and BAMIS pages: compost organic manure well, apply fertilizer/oilcake in 5–6 splits per year, and drain excess rainwater quickly.
   - The official betel pages do not state a verbatim "never use immature manure" prohibition or a betel-specific "urea timing in heavy rain" rule. Those claims were not invented; the module states the verified composting requirement and keeps the general Cornell urea/heavy-rain caution separate.
   - Crop matching uses normalized aliases for `betel`, `betel leaf`, `pan`, `paan`, `পান`, `পানপাতা` and `পান পাতা`. Other crops receive pair and application rules but no crop-specific guidance.
   - Admin visibility is limited to the existing audit feed plus a `fertilizer_compatibility_check` filter. There is no editable fertilizer rule console, because safety rules are static reviewed data. See `docs/FERTILIZER_SAFETY.md`.

---

## 2. Security & Identity Assumptions

1. **Roles and Permissions:**
   - Three standard roles:
     - `farmer`: Owns farms, views risk assessments, receives grounded advice, logs feedback, exports and deletes own data.
     - `officer`: Reviews farms in their own district or explicitly assigned farms, views regional aggregate risk assessments. New officer accounts start unapproved (`officerApproved: false`) and receive `403 OFFICER_NOT_APPROVED` until an administrator approves them.
     - `admin`: Manages knowledge sources and chunks, approves officers, audits users and system logs, seeds system parameters.
2. **Authentication & Token Lifecycle:**
   - JSON Web Tokens (JWT) are issued upon valid credentials.
   - JWTs are stored in `httpOnly` cookies named `token`: `sameSite: "none"` + `secure: true` in production (required for the split Vercel + Render deployment), and `sameSite: "lax"` + `secure: false` in development. Logout clears the cookie with the same attributes.
   - Authorization headers (`Bearer <token>`) are also accepted to support automated CLI scripts and API clients.
   - Passwords are salted and hashed using `bcrypt` with a minimum cost factor of 12.
3. **Consent & Data Sovereignty:**
   - Registration strictly requires `consent.dataProcessing = true`. Registrations with false or omitted consent are rejected immediately.
   - Farmers have guaranteed access to full JSON export (`/api/me/data-export`) and irrevocable cascading deletion (`/api/me`).

---

## 3. Technology Stack & Operational Assumptions

1. **Package Management & Workspaces:**
   - Root workspace using npm workspaces (`/client`, `/server`, `/shared`).
   - Shared models, DTOs, and enums reside in `/shared` and are referenced by both client and server.
2. **Environment & Fail-Fast Startup:**
   - Server validates all environment variables at boot via Zod schema (`server/src/config/env.ts`).
   - If required variables (`MONGODB_URI`, `JWT_SECRET`, etc.) are missing or malformed, the process exits immediately with code 1 and outputs a clear diagnostic guide explaining how to acquire each variable.
3. **Database & In-Memory Test Strategy:**
   - Development and production connect to MongoDB via Mongoose.
   - Automated tests run via `vitest`. Tests use an isolated test database or in-memory MongoDB provider (`mongodb-memory-server` or mock database connection) to ensure tests run deterministically in any offline or CI environment.
4. **Localization (i18n):**
   - Client localization uses standard JSON key-value bundles (`bn.json` as primary fallback, `en.json` secondary).
   - Server returns localized error messages or standardized error codes accompanied by Bangla translations.

---

## 4. Frontend Delivery & Verification Assumptions

1. **API base URL and deployment topologies:**
   - Same-origin builds use `VITE_API_BASE_URL=/api` (reverse proxy or platform rewrite). Split deployment (Vercel frontend + Render backend) uses the absolute Render URL, e.g. `https://your-service.onrender.com/api`, and requires production cookies to be `SameSite=None; Secure` plus CORS credentials with the exact `CLIENT_URL`. See `docs/DEPLOYMENT.md`.
   - Local development uses `client/.env.development` (`http://localhost:5000/api`); `vite dev` and `vite preview` proxy `/api` to the local server so cookies and CORS behave like production.
2. **Honest unavailable states:**
   - Advice is implemented against verified knowledge chunks and the stored risk snapshot. It returns `409 NO_ACTIVE_RISK` when no moderate/high risk is active and `409 NO_VERIFIED_KNOWLEDGE` when no verified source matches, rather than inventing guidance.
   - When the configured language model is unavailable or its draft cannot be traced to the supplied chunks, the API stores the verified chunk texts verbatim, marks the provider as `source_fallback`, and downgrades confidence one level.
   - Risk, weather, back-test, impact, officer and admin knowledge endpoints are implemented against real stored records and NASA POWER data. Empty results render empty states, not sample rows.
   - Unknown risk levels are labelled as unknown; no inferred or fabricated values are displayed. Farms without a risk snapshot stay grey on officer maps and count as `unknown`, not `low`.
3. **Session bootstrap:**
   - The public marketing routes (`/`, `/about-ai`, `/403`, `/offline`, `/design`) skip the initial `/api/auth/me` probe to avoid an expected `401` in the console and an unnecessary request. Auth and protected routes still probe `me` before guarding.
4. **Rendering and motion:**
   - Animations are CSS-based (reveal-on-scroll via `IntersectionObserver`, hover/pulse effects) and respect `prefers-reduced-motion`; the `framer-motion` dependency was removed to reduce the initial JS payload.
   - Web fonts are self-hosted through `@fontsource` (Hind Siliguri Bengali/Latin and Plus Jakarta Sans Latin) and imported in `client/src/main.tsx`. There is no Google Fonts runtime request.
   - The advice tab renders every action immediately and applies a CSS opacity/transform fade, so action space is reserved from first paint. The TTS status line also reserves its height. The median-of-3 advice CLS is **0.0001**.
   - A metric-adjusted local fallback (`Nirmala UI`, `size-adjust: 88%`) is used only while the Bengali display font loads, reducing heading reflow in Chromium. The landing CLS median is **0.018**, remaining under the 0.1 threshold.
5. **Verification scope and results:**
   - Automated: 218 tests pass across 33 suites (187 server tests across 22 files, including real-fixture risk-engine tests, fertilizer engine/routes, advisor Q&A, rotation engine/field-memory/routes, NASA POWER boundary guards, back-test warm-up clamping, soil-test validation, auth, role guards, privacy cascade, officer district normalization (case and Bangla), officer/farmer note access control, and production SPA-serving/fallback tests; 31 client tests across 11 files, including design system, fertilizer tab, rotation tab, onboarding wizard, language switching, Advice sub-tabs, and documented honest UI empty states for `NO_ACTIVE_RISK`, `NO_VERIFIED_KNOWLEDGE`, and `cold_wave-no-stage`). `npm run lint` and production builds are clean for both workspaces.
   - Production server smoke test: `NODE_ENV=production PORT=5055 node server/dist/src/server.js` returned `/api/health` `200` with MongoDB connected. A request carrying `Authorization` and `Cookie` headers produced a request log without either header value.
   - Production static serving: `server/src/app.ts` serves `client/dist` when `NODE_ENV=production`, applies no-cache to `index.html`, `sw.js`, and the manifest, immutable caching to hashed assets, and SPA fallback to `index.html` for non-API routes. `server/tests/spaFallback.test.ts` covers these behaviours.
   - Knowledge seed inventory: 18 sources / 48 chunks (46 verified, 2 needs_verification) defined in `server/src/data/knowledgeSeed.ts` after adding the BARC FRG 2024 source, crop water-need rows, and retrieval-constrained Q&A support. Run `npm run seed:knowledge --workspace server` to apply it. The stage-unset cold-wave gap is closed for retrieval; stage-specific water-depth and temperature guidance remains in the existing cold-wave chunks. Mustard water-need and mustard rotation remain unverified.
    - Screenshots: Public and authenticated routes are documented at desktop (1280px) and mobile (360px) in `docs/screenshots/`, covering landing, `/about-ai`, login, register, `/app` dashboard, `/app/farms/new`, farm-detail tabs (Risk, Advice, Back-test, Impact, Rotation, Fertilizer), `/app/settings`, `/officer`, `/admin`, `/admin/users`, and `/admin/knowledge`. Part 2/3 crops: `rotation-scorecard-*.png`, `rotation-scenario-*.png` (a hypothetical +20% rainfall / +1.5°C run, explicitly labelled as not a forecast), `rotation-ndvi-*.png` (real MODIS observations), `soil-test-dialog-empty-*.png`, `soil-test-dialog-filled-*.png`, and `fertilizer-lcc-*.png` (manual LCC reading 4, "BRRI critical range", no-dose disclaimer). All main pages were recaptured after the Part 3 redesign; full-page capture forces below-fold reveal sections visible without changing the rendered layout.
   - Lighthouse (production build on `localhost:5055`, Lighthouse 13.5.0, simulated mobile, seeded data and valid auth cookies, **median of 3**): landing **64** performance / 100 accessibility / 100 best practices / 100 SEO (CLS 0.018); dashboard **69** / 100 / 100 / 100 (CLS 0.066); advice **69** / 100 / 100 / **63** SEO (CLS 0.0001); rotation **68** / 100 / 100 / **63** SEO (CLS 0.0001); fertilizer **68** / 100 / 100 / **63** SEO (CLS 0.0001); admin **71** / 100 / 100 / 100 (CLS 0.001, accessibility up from 94). Baseline medians were 62/70/63/65/67/62 performance and admin CLS 0.200. Every performance score is still below the ≥80 target; the dashboard difference is within run-to-run noise. Reports: `docs/lighthouse-{landing,dashboard,advice,rotation,fertilizer,admin}-mobile.report.{json,html}`; medians: `docs/lighthouse-mobile-median3-summary.json`. Do not compare these with the older single-run 72/95/88/60 numbers, which used a different setup. The authenticated reports originally embedded the temporary preview `token` cookie in their run settings; it was redacted from all tracked report JSON/HTML files on 2026-11-17, and `JWT_SECRET` was rotated the same day so any retained copy of the old token is invalid and all pre-rotation sessions are rejected (see `docs/BUGS_FOUND.md` BUG-18).
   - PWA: service worker `agromind-shell-v4` is active and controls the page; Chrome `Page.getInstallabilityErrors` returned no errors; the manifest has PNG 192/512, maskable 512, and SVG icons. The cached `/offline` route renders correctly with `navigator.onLine=false`. Authenticated API data is not cached offline by design.
   - Client secret scan: no server env values or server-only env names were found in `client/dist` (JS/HTML/CSS/JSON/map assets). `.gitignore` excludes `.env` and `.env.*` except `.env.example`.
   - Dependency audit: `body-parser` was updated to 1.20.9 and `npm audit fix` updated `follow-redirects`. **6 advisories remain** (3 moderate, 1 high, 2 critical) in `vitest`/`@vitest/mocker`/`tinypool`, `react-router`/`react-router-dom`, and `zod`; all published fixes require breaking major upgrades. No high/critical advisory is known to be reachable in the current runtime path, but this has not been formally proven.
   - Repository text normalization: `.gitattributes` enforces LF for source/text files and marks images, fonts, PDFs and archives as binary. This keeps the Bangla UTF-8 JSON/TS/TSX files consistent across Windows and Unix checkouts.
    - Live API verification was run against the configured MongoDB Atlas cluster and NASA POWER: temporary real-coordinate farms, real current risk refreshes across multiple districts, and real weather. All temporary farms and the temporary user were deleted afterwards (13 farms, 52 risk snapshots, 29 audit logs, 1 user); no fabricated farmer, outcome, money, yield or water figures were stored. A later Part 2 screenshot pass used one temporary farmer, one farm and one rotation plan with real NASA POWER/MODIS data, then deleted them (1 user, 1 farm, 1 rotation plan, 1 evaluation, 17 audit logs). The Part 3 screenshot/Lighthouse pass used two temporary users (farmer and officer), one real-coordinate farm, four risk snapshots, one rotation plan, two evaluations, and five audit logs; all were deleted, with **0** `part3.preview.*` users remaining. The existing admin account was not modified. No fabricated values were stored.
   - Deployment: **not performed**. A local git repository now exists (initial commit), but there is no git remote, hosting credential, or deployment CLI, and no public URL exists. Manual steps are in `docs/DEPLOYMENT.md`.
6. **Part 2 assumptions:**
   - Climate scenarios apply only rainfall and temperature deltas to the real historical series. They do not model CO₂, humidity, wind, pests, or changed crop calendars. They are hypothetical, never persisted, and never treated as forecasts.
   - The four-axis scorecard deliberately labels cost/labour as a relative structural assumption and soil fertility as `insufficient` unless the plan contains a verified pulse crop. It never presents a money figure or an unverified soil threshold.
   - MODIS NDVI observations are a 250 m pixel average. The chart is contextual only; it is not a yield measurement or a field-level ground truth.
   - A soil test is stored exactly as reported. The app does not convert pH, organic matter, or nutrient values into a fertilizer dose.
   - LCC interpretation uses the BRRI statement that panels 3–4 are critical for most transplanted rice. It requires a printed card, refuses to classify photos, does not apply the transplanted threshold to direct-seeded rice, and never returns a nitrogen dose.
7. **Part 3 visual assumptions:**
   - The redesign is presentation-only. Risk rules, advice grounding, rotation/fertilizer calculations, auth, privacy, and API contracts were not changed. Empty and unavailable states remain honest.
   - The visual system uses one shared green/clay/sky token set, premium card/button/tab primitives, and self-hosted fonts. No charting, animation, or component library was added; motion stays CSS-only and reduced-motion safe.
   - Full-page screenshots force below-fold reveal sections and `content-visibility` sections into view so captures are not blank. This changes capture visibility only, not layout, content, or production behaviour.
   - Admin skeleton space is reserved for eight stat cards and four health tiles, and heading order is h1 → h2 → h3. This improved median admin CLS from 0.200 to 0.001 and accessibility from 94 to 100 in this setup.
   - Lighthouse scores are local, simulated-mobile evidence, not field measurements or deployed results. They do not prove the ≥80 performance target or replace real Android device testing; both remain open.

8. **Part 4 assumptions:**
   - District matching normalizes English case/whitespace and accepts the Bangla district name. It does not use fuzzy matching or a geocoder. Unmatched free-text values are retained as-is, so a completely different spelling still does not match.
   - Officer notes are visible to the farmer, the farm's assigned officer, same-district officers, and admins. Farmer notes are visible only to the farm owner. Neither note stream calls an LLM.
   - Officer note writes are audit-logged with the note ID, author district, and body length; the note text itself is not copied into the audit log.
   - The Advice tab defaults to Automated Analysis so existing farmer behaviour is unchanged; Officer Advice and My Notes are one click away. Non-owners see a private-note empty state instead of an error.
   - Notes are stored as plain text and are not searched, edited by officers, or exposed through the farmer data-export endpoint; export coverage for notes remains a follow-up decision.
   - Screenshot recapture for the Part 4 Advice sub-tabs, the officer district dropdown, the market card, the FRG dose panel, free-text fertilizer/crop, and grounded/escalated advisor answers is **blocked**, not skipped: the configured MongoDB Atlas cluster refused DNS resolution from this environment and BARC was unreachable, and using synthetic farms for public-facing screenshots would conflict with Rule 1. The implemented behaviour is covered by `server/tests/notes.test.ts`, `server/tests/officerDistrict.test.ts`, and the existing client tests instead.
