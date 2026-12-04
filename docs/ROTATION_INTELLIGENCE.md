# Crop Rotation Intelligence

This document describes the crop-rotation module: what it does, which inputs are real, which parts are models or assumptions, how reliability is computed, and what the module deliberately does not claim.

The module is a **support tool**. It does not replace the farmer's own judgement or local extension advice. That warning is rendered on every Rotation screen in Bangla and English.

---

## 1. Scope

The module supports:

- verified rice-based rotation options and a rice-rice baseline;
- a 12-crop catalog with FAO-56 Kc values (rice, wheat, maize, lentil, mungbean, potato, groundnut, soybean, sunflower, tomato, onion, cabbage);
- free-text crop entry resolved against catalog aliases, with unknown names refused;
- farmer-defined rotation plans of up to six crops;
- a monthly FAO-56 water budget using real NASA POWER climate history;
- a multi-year historical stress test using the existing verified risk rules;
- MODIS MOD13Q1 NDVI as supporting evidence when available;
- evidence cards that label every claim as observation, model, source, farmer input, or assumption;
- explicit data-gap and confidence reporting;
- JSON export with the plan, evaluation and bilingual disclaimer.

It does **not**:

- predict yield, income, water savings, or farmer outcomes;
- recommend fertilizer, pesticide, or variety doses;
- claim district-level rotation suitability without a verified district-specific source;
- model irrigation efficiency, soil water storage, salinity, or machinery availability;
- make mustard selectable until a verified Bangladesh-specific water-need coefficient is sourced.

---

## 2. Verified inputs

### 2.1 Crop water coefficients (FAO-56 Table 12)

Only single crop coefficients (Kc) from FAO-56 Chapter 6, Table 12 are used. The source is `https://www.fao.org/3/x0490e/x0490e0b.htm`.

| Crop key | Crop | Kc initial | Kc mid-season | Kc end-season | Status |
| --- | --- | ---: | ---: | ---: | --- |
| `rice` | Rice | 1.05 | 1.20 | 0.90 | verified |
| `wheat` | Spring wheat | 0.30 | 1.15 | 0.40 | verified |
| `lentil` | Lentil | 0.40 | 1.10 | 0.30 | verified |
| `mungbean` | Green gram / mungbean | 0.40 | 1.05 | 0.60 | verified |
| `potato` | Potato | 0.50 | 1.15 | 0.75 | verified |
| `maize` | Maize | 0.30 | 1.20 | 0.60 | verified |
| `groundnut` | Groundnut | 0.40 | 1.15 | 0.60 | verified |
| `soybean` | Soybean | 0.40 | 1.15 | 0.50 | verified |
| `sunflower` | Sunflower | 0.35 | 1.15 | 0.35 | verified |
| `tomato` | Tomato | 0.60 | 1.15 | 0.90 | verified |
| `onion` | Onion | 0.70 | 1.05 | 0.75 | verified |
| `cabbage` | Cabbage | 0.70 | 1.05 | 0.95 | verified |
| `mustard` | Mustard | — | — | — | **needs verification** |

Where Table 12 gives an end-season range, the conservative upper value is used: rice `0.90` from `0.60–0.90`, wheat `0.40` from `0.25–0.40`, and mungbean `0.60` from `0.35–0.60`. Rapeseed/canola is **not** treated as mustard.

Mustard is intentionally not selectable. The API returns `422 WATER_NEED_NOT_VERIFIED` if a plan includes it, and the suggestion response lists it under `needsVerification` with reason `NO_MUSTARD_KC` or `MUSTARD_WATER_NEED_NOT_VERIFIED`.

The rotation UI and API accept free-text crop names. Known names resolve through the central crop catalog (English and Bangla aliases); unknown names remain unresolved and receive `422 CROP_KEY_UNRESOLVED` rather than an invented Kc. Jute is not in the rotation catalog because no verified FAO-56 Kc was sourced. Betel is fertilizer-alias-only and is not rotation-selectable.

### 2.2 Rotation options

| Rotation id | Sequence | Status |
| --- | --- | --- |
| `rotation-rice-fallow-rice` | Boro rice Jan–Apr; T. Aman rice Jul–Oct | verified baseline |
| `rotation-lentil-mungbean-aus-aman` | Lentil Nov–Feb; Mungbean Mar–Apr; T. Aus May–Jul; T. Aman Aug–Oct | verified |
| `rotation-wheat-mungbean-aman` | Wheat Nov–Mar; Mungbean Apr–May; T. Aman Jun–Oct | verified |
| `rotation-aman-potato-boro` | Potato Nov–Feb; Boro Mar–Jun; T. Aman Jul–Oct | verified, with `T_AUS_OMITTED_OVERLAP` |
| `rotation-aman-mustard-boro` | Mustard Nov–Feb; Boro Mar–Jun; T. Aman Jul–Oct | **needs verification**, not selectable |

The potato option is a three-crop subset of a four-crop pattern in the SJA study. T. Aus is omitted because its monthly window overlaps adjacent crops; this is recorded as a data gap.

### 2.3 Sources

- FAO-56, *Crop evapotranspiration*: `https://www.fao.org/3/x0490e/x0490e00.htm`
- FAO-56 Table 12: `https://www.fao.org/3/x0490e/x0490e0b.htm`
- BARI Annual Report 2014-15: `https://objectstorage.ap-dcc-gazipur-1.oraclecloud15.com/n/axvjbnqprylg/b/V2Ministry/o/office-bari/2024/12/804c3d6357cb49c9a81fca252fca2eda.pdf`
- BJAR mustard study: `https://doi.org/10.3329/bjar.v50i4.92406`
- SJA crop sequences: `https://www.banglajol.info/index.php/SJA/article/download/24187/16510`
- BAJ lentil-mungbean study: `https://doi.org/10.3329/baj.v21i1.39367`
- IRRI four-crop article: `https://ricetoday.irri.org/modification-of-nutrient-requirements-for-a-four-crop-based-cropping-system-to-increase-system-productivity-maintain-soil-fertility-and-achieve-sustainable-intensification/`

---

## 3. Real data sources

### 3.1 NASA POWER

- Endpoint family: `https://power.larc.nasa.gov/api`
- Daily variables: `T2M_MAX`, `T2M_MIN`, `PRECTOTCORR`, `RH2M`.
- The module fetches daily history from **1981-01-01** to yesterday in approximately ten-year chunks (`HISTORY_CHUNK_DAYS = 3652`).
- 1981-01-01 is the earliest verified date. A request for 1979 is rejected by NASA POWER with HTTP 422.
- Fill values are treated as missing, never as zero.
- Weather history is cached for six hours; stale cache is labelled, not silently reused.

### 3.2 MODIS MOD13Q1 NDVI

- ORNL DAAC REST API: `https://modis.ornl.gov/rst/api/v1`
- Product: `MOD13Q1`, band `250m_16_days_NDVI`.
- The API accepts at most **10 composites per subset request**, so the client chunks requests.
- NDVI values are scaled by `0.0001`; fill value `-3000` is discarded.
- The module requests the last three years and uses real `modis_date` bounds.
- If NDVI is unavailable, the evaluation continues with `ndvi.available = false` and records `NDVI_UNAVAILABLE`; no value is fabricated.

---

## 4. Algorithms

### 4.1 Field memory

`server/src/services/fieldMemory.ts` builds:

- monthly climatology (mean rainfall, Tmax, Tmin, dry days, heavy-rain days, cold days, heat days);
- stress months from month-level thresholds derived from the verified risk rules;
- gap periods: months whose long-term mean rainfall is below **50 mm**;
- NDVI summary when available;
- data gaps and data sources.

Stress months and gap periods are **monthly climatology proxies**, not daily event detections. The evaluation records `STRESS_MONTHS_FROM_CLIMATOLOGY` and `GAP_THRESHOLD_MODELED`.

### 4.2 Reference evapotranspiration

ETo is computed with Hargreaves-Samani from real NASA POWER Tmax/Tmin and latitude:

```
Ra_mm = Ra_MJ × 0.408
ETo   = 0.0023 × Ra_mm × (Tmean + 17.8) × sqrt(Tmax - Tmin)
```

`Ra_MJ` is extraterrestrial radiation from FAO-56 Chapter 3. NASA POWER monthly `EVPTRNS` is actual ET, not reference ETo, so it is not used for this calculation. The result is labelled `NASA-derived model`.

### 4.3 Monthly water budget

For each crop in a plan:

```
waterNeedMm = Σ(Kc × ETo_month)
rainfallMm  = Σ(mean monthly rainfall)
gapMm       = max(0, waterNeedMm - rainfallMm)
coverage    = min(1, rainfallMm / waterNeedMm)
```

The rotation-level `waterCoverage` is the **minimum** `coverage` across all
crops, not an aggregate rainfall/need ratio. A rotation is only as water-secure
as its most water-stressed crop; aggregating would let monsoon rice hide a
dry-season lentil deficit.

Kc is interpolated linearly across the modeled season with stage proportions:

- initial 25%
- development 25%
- mid-season 30%
- late 20%

These proportions are a documented model assumption (`KC_STAGE_PROPORTIONS_MODELED`), not farmer-provided stage dates.

### 4.4 Historical stress test

For each crop and each year from 1981 to the last complete year:

1. Build the crop window from the plan's start and end months.
2. Skip incomplete seasons (`SEASON_NOT_COMPLETE`) and seasons with no evaluable days (`INSUFFICIENT_DATA`).
3. Run the existing verified risk rules with a 30-day warm-up.
4. For rice, additionally run a flowering sub-window covering the middle 20% of the season (50%–70%) with `stage = "flowering"`, and keep only heat alerts.
5. Classify the crop-year:
   - `failed` if any high alert;
   - `at_risk` if any moderate alert;
   - `held` otherwise.

`yearsEvaluated` counts **crop-years**, not calendar years. Exact flowering dates are modeled, not farmer-provided (`EXACT_FLOWERING_DATES_MODELED`).

### 4.5 Reliability and confidence

```
reliabilityScore = 0.7 × heldRatio + 0.3 × waterCoverage
```

- High: score ≥ 0.80
- Medium: score ≥ 0.60
- Low: otherwise

If fewer than five crop-years are evaluated, reliability is forced to `low` and `INSUFFICIENT_HISTORY` is recorded.

Confidence is separate from reliability:

- High: ≥ 40 crop-years, NDVI available, all water budgets complete;
- Moderate: ≥ 20 crop-years;
- Low: otherwise.

Confidence reason codes: `CONFIDENCE_HIGH`, `CONFIDENCE_MODERATE`, `CONFIDENCE_LOW`, `INSUFFICIENT_HISTORY`. Confidence is never upgraded by assumptions.

### 4.6 Suggestions

The baseline is always returned. Up to two verified alternatives are ranked by the selected priority:

- `max_yield`: crops per year, then lower modeled water demand;
- `save_water`: lower modeled water demand, then pulse share;
- `improve_soil`: higher pulse share, then lower water demand;
- `reduce_cost`: lower irrigation dependence, then fewer crops.

Additional constraints:

- `irrigationAccess = "rainfed"` prioritizes lower modeled water demand and flags `RAINFED_CONSTRAINT_CONFLICT` when a rice-dependent option is still shown;
- `machinery = "not_available"` prioritizes fewer crops and flags `MACHINERY_CONSTRAINT_NOT_MODELED`.

Ranking weights are **documented assumptions**, not verified agronomy. Every alternative carries an `assumption` evidence card saying so.

---

## 5. API

Base path: `/api/farms/:id/rotation`. All routes require authentication and farm access (owner, assigned officer, an approved officer in the same district, or admin).

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/suggest` | Rank verified rotation options for a priority and constraints. |
| `POST` | `/` | Create a rotation plan. |
| `GET` | `/` | List plans with each plan's latest evaluation summary. |
| `GET` | `/:planId` | Get one plan and its latest evaluation. |
| `GET` | `/:planId/evaluations` | List up to 20 evaluations, newest first. |
| `GET` | `/:planId/evaluation` | Get the latest evaluation, or `404`. |
| `POST` | `/:planId/evaluate` | Fetch field memory, evaluate, and store a new evaluation. |
| `POST` | `/:planId/scenario` | Re-evaluate with rainfall/temperature deltas; returns a hypothetical result and writes no evaluation. |
| `GET` | `/:planId/export` | Export plan + evaluation + bilingual disclaimer as JSON. |

Errors:

- `404 NOT_FOUND`: unknown farm/plan, or no evaluation yet.
- `422 CROP_KEY_UNRESOLVED`: a crop name cannot be mapped to a verified key.
- `422 WATER_NEED_NOT_VERIFIED`: no verified Kc exists for a crop.
- `422 EMPTY_SEQUENCE`: evaluation was requested for an empty plan.
- `400 EVALUATION_REQUIRED`: export requested before evaluation.

Audit actions: `rotation_suggest`, `rotation_plan_create`, `rotation_evaluate`, `rotation_scenario`, `rotation_export`. `rotation_scenario` records the deltas and `persisted: false`; no evaluation document is created.

See `docs/API_CONTRACT.md` for full request and response examples.

---

## 6. Data gaps and limitations

The evaluation exposes machine-readable data-gap codes:

| Code | Meaning |
| --- | --- |
| `HISTORY_START_1981` | History starts in 1981; earlier years are not available. |
| `STRESS_MONTHS_FROM_CLIMATOLOGY` | Stress months are monthly proxies, not daily detections. |
| `GAP_THRESHOLD_MODELED` | The 50 mm gap threshold is a model assumption. |
| `NDVI_WINDOW_LIMITED` | NDVI covers only the last three years. |
| `NDVI_UNAVAILABLE` | NDVI could not be retrieved; evaluation continued without it. |
| `EXACT_FLOWERING_DATES_MODELED` | Rice flowering is modeled as the middle 20% of the season. |
| `IRRIGATION_EFFICIENCY_NOT_MODELED` | Irrigation losses and efficiency are not modeled. |
| `SOIL_WATER_STORAGE_NOT_MODELED` | Soil water storage is not modeled. |
| `SOIL_SALINITY_NOT_ASSESSED` | Salinity is not assessed. |
| `DISTRICT_ROTATION_FIT_NOT_VERIFIED` | No district-specific rotation-fit source is used. |
| `MACHINERY_CONSTRAINT_NOT_MODELED` | Machinery availability is used only as a ranking preference. |
| `KC_STAGE_PROPORTIONS_MODELED` | Stage durations are modeled, not observed. |
| `INSUFFICIENT_HISTORY` | Fewer than five crop-years were evaluated. |
| `MUSTARD_WATER_NEED_NOT_VERIFIED` | Mustard has no verified Kc and is not selectable. |
| `T_AUS_OMITTED_OVERLAP` | T. Aus was omitted from a documented four-crop pattern because of month overlap. |
| `RAINFED_CONSTRAINT_CONFLICT` | A rainfed constraint conflicts with a rice-dependent option. |

Scenario responses add `SCENARIO_DATA_GAP` (the result is hypothetical) and `SCENARIO_NDVI_DATA_GAP` (NDVI is not re-fetched or transformed for the scenario). Neither is ever stored in a saved evaluation.

Sensitivity note codes: `water_gap`, `heat_frequency`, `heavy_rain_frequency`, `drought_frequency`, `cold_wave_frequency`, `no_dominant`.

Other limitations:

- No yield, income, or water-savings prediction.
- No fertilizer, pesticide, or variety recommendation.
- No district-level suitability claim.
- No modeling of irrigation efficiency, soil storage, salinity, or machinery.
- The historical test is retrospective, not a forecast.

---

## 7. Part 2 additions

### 7.1 Scorecard (`rotationEngine.buildRotationScorecard`)
Four axes are always shown, each with its own honesty status:

| Axis | Status | What it means |
| --- | --- | --- |
| Water resilience | `derived` | The evaluation's worst-crop `waterCoverage`. |
| Yield stability | `derived` (or `insufficient`) | `yearsHeld / yearsEvaluated` from the retrospective test. |
| Soil fertility | `source_backed` (or `insufficient`) | Only when the plan contains a verified pulse crop; cites the BAJ DOI `10.3329/baj.v21i1.39367`. |
| Cost and labour | `assumption` | A relative structural score (`crops/year + rice share`), never a money figure. |

The soil axis does not use an unverified soil-test threshold. An optional structured `soilTest` is stored on the farm as reported and is not converted into a score or dose.

### 7.2 Climate scenario
- The endpoint reuses the same `evaluateRotation` path; it does not implement a second model.
- `rainfallChangePercent` is limited to -50…50 and `temperatureChangeC` to -5…5.
- Rain and temperature arrays are transformed, then monthly climatology, stress months, and gap periods are rebuilt.
- At `0/0` the function returns the same field-memory object, so the numbers are identical to the saved baseline.
- The result is labelled `Hypothetical scenario — not a forecast` / `কাল্পনিক দৃশ্যকল্প — পূর্বাভাস নয়` and is never persisted.

### 7.3 NDVI series and the satellite/ground explainer
- Evaluations now include sorted `ndvi.observations[]`; the UI draws a line chart when observations exist.
- When NDVI is unavailable, the UI keeps the explicit unavailable state and draws no line.
- The reusable `RemoteSensingNote` component states that MODIS NDVI is a 250 m pixel average, not a field measurement, and cannot measure yield, soil nitrogen, or a single leaf's colour.

### 7.4 Local verification risk
Every rotation evidence card and every fertilizer pair/caution/crop-guidance item carries a bilingual `localVerificationRisk` reminder. A cited source is evidence, not proof that the rule applies to a specific field.

### 7.5 Leaf Colour Chart (LCC)
- Source: BRRI Knowledge Bank, `https://knowledgebank-brri.org/how-to-use-lcc.php` (retrieved 2026-11-15).
- BRRI states that readings between panels 3 and 4 are the critical range for most transplanted rice, with lower readings indicating deficiency and higher readings indicating surplus nitrogen.
- There is no single universal threshold: variety and establishment system matter, and local calibration is required. The IRRI LCC page could not be fetched during implementation.
- The tool therefore requires a manual reading from a printed LCC card. It does not analyze camera photos (colour calibration is not reliable), accepts no image, and never returns a nitrogen dose.
- Direct-seeded rice is reported as `not_applicable`, with advice to seek local calibration instead of borrowing the transplanted threshold.

---

## 8. UI behavior

The Rotation tab is available on every farm detail page.

- A persistent warning banner shows the Bangla disclaimer and its English translation.
- The suggestion card always shows the baseline and up to two alternatives, with evidence and data-gap badges.
- The create-plan card accepts up to six crops with start/end months.
- The plans list shows the latest reliability badge, or “not evaluated”.
- The evaluation panel shows reliability, confidence, crop-years, water coverage, sensitivity, monthly water budgets, per-crop stress history, gap periods, the four-axis scorecard, the scenario lab, the NDVI chart and explainer, evidence cards with local-verification risk, data gaps, sources, and export.
- The scenario lab shows the bilingual hypothetical label and never offers to save the result.
- Export downloads `rotation-<planId>-<date>.json`.
- “Regional modules coming soon” is a placeholder for the Haor Clock and Salinity Shield; neither is implemented.

Part 2 screenshots (desktop 1280px / mobile 360px) in `docs/screenshots/`:

- `rotation-scorecard-1280.png`, `rotation-scorecard-360.png` — four-axis scorecard with the structural-assumption and insufficient-data labels.
- `rotation-scenario-1280.png`, `rotation-scenario-360.png` — a real hypothetical +20% rainfall / +1.5°C run with the “not a forecast” label and no save action.
- `rotation-ndvi-1280.png`, `rotation-ndvi-360.png` — the real MODIS NDVI observation chart and the satellite-vs-ground explainer.

Bangla is the default language; English is available through the language switcher.

---

## 9. Verification

Run:

```powershell
npm test --workspace server
npm test --workspace client
npm run lint --workspace server
npm run lint --workspace client
npm run build --workspace server
npm run build --workspace client
```

Current local result:

- Server: **172 tests / 19 files** pass.
- Client: **28 tests / 10 files** pass.
- `tsc --noEmit` passes for both workspaces.
- Production builds pass for both workspaces.

Rotation-specific tests:

- `server/tests/rotationEngine.test.ts` — crop inference, month ranges, Kc interpolation, ETo, outcome classification, water budget, missing-climatology refusal, worst-crop water coverage, stress test, evaluation errors, evidence labels/sources, local-verification risk, assumption cards, NDVI confidence cap, four-axis scorecard, and hypothetical scenarios (0/0 identity, non-mutation, data-gap labeling).
- `server/tests/fieldMemory.test.ts` — monthly climatology, stress months, circular gap periods.
- `server/tests/rotationRoutes.test.ts` — suggestion, unresolved crop, missing water need, create, evaluate, hypothetical scenario (no persistence), scenario validation, list, export, audit, officer/farmer access control, unverified knowledge chunk, client source-override rejection.
- `server/tests/lccEngine.test.ts` — BRRI 3–4 critical range, direct-seeded refusal, no-dose guarantee, source citation.
- `server/tests/fertilizerRoutes.test.ts` — LCC interpretation route and impossible-reading validation.
- `server/tests/nasaPower.test.ts` — ISO dates, location keys, date arithmetic, pre-1981 rejection.
- `server/tests/backtest.test.ts` — earliest-date warm-up clamped to 1981-01-01.
- `client/tests/rotation-tab.test.tsx` — persistent banner, empty state, saved plan + evaluation, scorecard, NDVI explainer, hypothetical scenario labeling, suggestion flow.

---

## 10. Future work

- Source a verified Bangladesh-specific mustard water-need coefficient before making mustard selectable.
- Add district-specific rotation-fit sources before claiming geographic suitability.
- Add verified stage-duration data instead of modeled Kc proportions.
- Model irrigation efficiency and soil water storage only with citable parameters.
- Build **Haor Clock** and **Salinity Shield** only after verified thresholds and exposure models exist. They remain roadmap items and are not implemented.
