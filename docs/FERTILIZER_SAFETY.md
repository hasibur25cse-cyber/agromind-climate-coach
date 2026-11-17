# Fertilizer Safety Module

**Status:** implemented and locally verified
**Last updated:** 2026-11-11
**Rule version:** `1.1.0`

This module is a **fertilizer compatibility and application-safety checker**, not a fertilizer recommendation engine. It never chooses a fertilizer, never calculates a dose, and never tells a farmer that an unverified mixture is safe.

---

## 1. What the module does

- Lists a fixed set of fertilizer products: urea, DAP, TSP, SSP, MOP, SOP, gypsum, lime/dolomite and zinc sulphate.
- Ammonium nitrate is retained in the data only for compatibility checks and is **not selectable**, because it is restricted or uncommon in the target context.
- Checks every pair in a selection of 2-4 products.
- Returns `compatible`, `caution`, `incompatible`, or `unknown` for each pair and for the overall selection.
- Adds field-condition application cautions (dry, standing water, heavy rain expected).
- Adds crop-specific guidance when the farm crop matches a verified crop module (currently betel leaf).
- Cites a source URL and a verbatim quote for every rule that produces a result.
- Falls back to `unknown` - not `compatible` - when no verified rule exists.

The persistent banner and disclaimer make the support-tool status explicit in both Bangla and English.

---

## 2. Verified sources

| ID | Source | Publisher | Used for |
| :--- | :--- | :--- | :--- |
| `barc-frg-2024` | [Fertilizer Recommendation Guide 2024](https://apps.barc.gov.bd/fertilizer_recommendation/FRG%20English%2030.10.2024.pdf) | Bangladesh Agricultural Research Council (BARC) | Zinc + phosphate storage; urea on standing water |
| `cfi-bulk-blend-2013` | [Bulk Blend Manual](https://fertilizercanada.ca/wp-content/uploads/2017/10/cfi_bulkblendmanual2013_en_v02.pdf) | Fertilizer Canada (CFI) | Urea + ammonium nitrate; urea + SSP/TSP; calcium blends |
| `sdsu-corn-2019` | [Corn Fertilizer Recommendations](https://extension.sdstate.edu/sites/default/files/2019-09/S-0003-28-Corn.pdf) | South Dakota State University Extension | Urea + DAP compatibility |
| `cornell-urea-volatilization` | [Ammonia Volatilization from Urea](http://nmsp.cals.cornell.edu/publications/factsheets/factsheet21.pdf) | Cornell University Nutrient Management Spear Program | General urea + heavy-rain caution |
| `ais-betel-leaf` | [পান চাষ পদ্ধতি](https://ais.gov.bd/pages/ekrishi/%E0%A6%AA%E0%A6%BE%E0%A6%A8-2e6e5c-6922da9181fc96cef9eb69ae) | Agriculture Information Service (AIS), Bangladesh | Betel organic manure and split application |
| `bamis-betel-leaf` | [পান (অর্থকরী ফসল)](https://www.bamis.gov.bd/crops/view/11) | BAMIS, Department of Agricultural Extension | Betel organic manure composting; excess rainwater drainage |

All sources were retrieved on 2026-11-10 or 2026-11-11 and are marked `verified` in `server/src/data/fertilizerRules.ts`.

---

## 3. Betel leaf (পান) guidance

### 3.1 What was verified

The BAMIS betel-leaf page states, under good agricultural practice:

> জৈব সার ভালোভাবে পচানো।

It also states, under weather and disaster management:

> তাড়াতাড়ি অতিরিক্ত বৃষ্টির পানি বের করার ব্যবস্থা করুন।

The AIS betel-leaf page states:

> চারা লাগানোর পূর্বে হেক্টরপ্রতি ৮-১০ টন পচা গোবর সার ভালভাবে মাটির সাথে মিশিয়ে দিতে হবে।

> সার ও খৈল বছরে ৫-৬ টি ভাগে প্রয়োগ করা যেতে পারে।

> খৈল পচিয়ে তারপরে বরজে দিলে গাছ ভাল ভাবে গ্রহণ করতে পারে ও রোগবালাই কম হবে।

The AIS new-garden table also lists urea at 217 kg/ha in **12 splits**, starting two months after planting and repeating every 30 days. The BAMIS new-garden table lists urea at 515 g per shotok per year in **5 splits** (103 g per split), starting two months after planting and repeating monthly.

### 3.2 Rules added

| Rule ID | Status | Guidance | Quote | Source |
| :--- | :--- | :--- | :--- | :--- |
| `betel-organic-manure-decomposed` | caution | Compost organic manure well before use; AIS specifies decomposed cow dung before planting | জৈব সার ভালোভাবে পচানো। | BAMIS |
| `betel-urea-split-application` | caution | Apply fertilizer and oilcake in 5-6 splits per year; the AIS new-garden table uses 12 urea splits | সার ও খৈল বছরে ৫-৬ টি ভাগে প্রয়োগ করা যেতে পারে। | AIS |
| `betel-rain-drainage` | caution | Drain excess rainwater quickly from betel beds | তাড়াতাড়ি অতিরিক্ত বৃষ্টির পানি বের করার ব্যবস্থা করুন। | BAMIS |

The UI explains that the module does **not** recommend a dose. The dose figures above are source context for reviewers, not output from the module.

### 3.3 What could not be verified verbatim

- **"Never use immature or raw organic manure"** was not found as an explicit prohibition on either official page. The verified instruction is positive: compost organic manure well, and AIS specifies *decomposed* cow dung (`পচা গোবর`) and decomposed oilcake (`খৈল পচিয়ে`). The UI therefore says "must be composted well" and "do not assume fresh manure is safe", rather than claiming an explicit official ban.
- **"Apply urea in small split doses especially during heavy rain"** was not found as a betel-specific official statement. BAMIS gives general excess-rainwater drainage advice; it does not link urea timing to heavy rain for betel. The module does not invent that link. The general Cornell urea/heavy-rain caution still applies to any urea selection, and the BAMIS drainage caution is shown separately.
- A general (non-official, non-betel-specific) gardening source says raw cow dung can burn roots. It was not used as a rule source because it is not an official Bangladesh agricultural source.

These gaps are deliberate and are preferable to fabricating a verbatim prohibition.

### 3.4 Crop matching

Farm crop names are user-entered free text. The engine normalizes spaces, hyphens and underscores and matches these aliases:

- English: `betel`, `betel leaf`, `pan`, `paan`
- Bangla: `পান`, `পানপাতা`, `পান পাতা`

Unmatched crops receive no crop guidance. They still receive all pair and application rules.

---

## 4. Engine behaviour

1. **Pair evaluation.** Every unordered pair is checked against pair rules. A product can appear in two rules; the highest-severity matching rule wins (`incompatible` > `caution` > `compatible`), then the more specific rule, then declaration order.
2. **Unknown is explicit.** If no pair rule matches, the pair is `unknown` with no source. The overall result also reports `unknownPairs`.
3. **Application cautions.** Field-condition rules add product-specific cautions. The current rules are for urea on standing water (incompatible) and urea with heavy rain expected (caution). `applicationMethod` is accepted and returned as context but does not currently change any rule.
4. **Crop guidance.** Crop rules are added when the farm crop resolves to `betel`. Crop guidance participates in the overall status and in the source list.
5. **Overall status.** Worst status across pairs, application cautions and crop guidance. An empty evaluation is `unknown`.
6. **No doses.** The engine has no dose field and performs no arithmetic on fertilizer quantities.

---

## 5. API

### 5.1 List products

`GET /api/farms/:id/fertilizer/products`

- Authenticated with farm access (farmer owner, assigned/district officer, or admin).
- Returns the 9 selectable products, crop guidance for the farm crop, the bilingual disclaimer, and `ruleVersion`.
- Example response fields: `products[]`, `cropGuidance[]`, `disclaimer`, `ruleVersion`.

### 5.2 Check compatibility

`POST /api/farms/:id/fertilizer/compatibility`

```json
{
  "productIds": ["urea", "ssp"],
  "fieldCondition": "rain_expected",
  "applicationMethod": "broadcast"
}
```

- `productIds`: 2-4 unique selectable product IDs.
- `fieldCondition`: optional `dry | standing_water | rain_expected`.
- `applicationMethod`: optional `broadcast | banded | starter` (context only).
- Returns `status`, `pairs[]`, `applicationCautions[]`, `cropGuidance[]`, `unknownPairs`, `sources[]`, `disclaimer`, `ruleVersion`, `evaluatedAt`, and `input`.
- Writes audit action `fertilizer_compatibility_check` with product IDs, status, field condition, application method and rule version. No dose or personal data is written.

Errors:

| Code | HTTP | Meaning |
| :--- | :--- | :--- |
| `UNAUTHORIZED` | 401 | No valid session |
| `FORBIDDEN` | 403 | Farm not accessible to this user |
| `NOT_FOUND` | 404 | Farm does not exist |
| `UNKNOWN_FERTILIZER` | 422 | Product ID is not in the catalogue |
| `DUPLICATE_FERTILIZER` | 422 | Same product selected twice |
| `FERTILIZER_NOT_SELECTABLE` | 422 | Product exists but is not selectable (ammonium nitrate) |

---

## 6. Admin visibility decision

**Decision:** expose fertilizer checks through the existing audit feed; do not add a separate fertilizer admin screen or editable rule console.

Reasons:

- The module is a farmer-facing safety lookup, not an operational workflow that an admin must approve or schedule.
- Every check already writes `fertilizer_compatibility_check` with actor, farm, product IDs, field condition, application method, status and rule version. Admins can see these entries in the existing audit feed.
- `fertilizer_compatibility_check` was added to the admin dashboard's audit-action filter so administrators can isolate these events.
- The rules and product catalogue are static, code-reviewed data. Making them editable in the UI would allow safety guidance to change without review or version control, which conflicts with the verified-knowledge rules.
- Admin edits to knowledge sources already have their own audited workflows; fertilizer safety rules are intentionally not part of that mutable content path.

If future operations need per-district fertilizer availability or officer review, that should be designed as a separate, sourced feature rather than a free-form admin editor.

---

## 7. Part 2 additions

### 7.1 Local verification risk
Every fertilizer pair, application caution, and crop-guidance item now carries `localVerificationRisk`. It states in English and Bangla that the cited rule is a verified published source, not a verification for the user's specific field, product formulation, or water condition. The crop-guidance card, pair cards, and application-caution cards render this text.

### 7.2 Optional structured soil test
- Farms can store an optional `soilTest` with `ph`, `organicMatterPercent`, `nitrogenPpm`, `phosphorusPpm`, `potassiumPpm`, and `testedAt`.
- It is available during onboarding and can be edited from the farm detail page.
- Values are stored exactly as reported by a laboratory or test kit. The module does not convert them into a fertilizer dose or infer missing nutrients.
- Existing farms without `soilTest` work unchanged.

### 7.3 Leaf Colour Chart (LCC) interpretation
- **Source:** BRRI Knowledge Bank, `https://knowledgebank-brri.org/how-to-use-lcc.php`, retrieved 2026-11-15.
- BRRI states that readings between panels 3 and 4 are the critical range for most transplanted rice. Lower readings indicate deficiency; readings darker than panel 4 indicate surplus fertilizer nitrogen.
- **No universal threshold:** the critical value can vary with variety, establishment system, and local conditions. Local calibration is required. The IRRI LCC page could not be fetched during implementation.
- **Manual card only:** the UI requires a reading taken against a printed LCC card in shade. It does not analyze camera photos because phone cameras are not colour-calibrated. A photo may be kept only as a field record.
- **No dose:** the API always returns `notDoseRecommendation: true`. It gives an interpretation and asks the farmer to confirm any nitrogen decision with a local agriculture officer.
- **Direct-seeded rice:** reported as `not_applicable`; the transplanted threshold is not applied. The farmer is told to obtain local calibration.
- **Endpoint:** `POST /api/farms/:id/fertilizer/lcc`; audit action `fertilizer_lcc_check`, no persistence.

---

## 8. Limitations

- The product list is intentionally small and does not cover every marketed fertilizer, blend, or micronutrient product.
- Absence of a rule is reported as `unknown`. It is not evidence of safety.
- `applicationMethod` is recorded but does not alter compatibility results.
- Crop guidance currently covers betel leaf only. Other crops receive no crop-specific guidance.
- Crop matching uses fixed aliases; unusual spellings or mixed-language crop names may not match.
- The compatibility engine does not use soil test values, crop stage, water volume, temperature, or product formulation. A structured soil test can be stored, but it is not converted into a dose or a compatibility decision.
- The module does not replace the product label, local extension advice, or protective equipment.
- The AIS and BAMIS pages are official but can change. Each source has a retrieval date; re-verify quotes before extending or reusing the rules.
- The exact betel-specific "immature manure prohibition" and "urea during heavy rain" claims remain unverified (see section 3.3).

---

## 9. Verification

- `npm run lint` passes for shared, server and client.
- `npm test` passes: 172 server tests across 19 files and 28 client tests across 10 files (200 total).
- `npm run build` passes for shared, server and client.
- Server tests cover rule selection, unknown fallbacks, source deduplication, application cautions, crop aliases, betel quotes/sources, and route-level access/validation/audit behaviour.
- Client tests cover the persistent safety banner, betel guidance rendering, a verified incompatible pair with its real source, the LCC card requirement, and the honest `unknown` result.
- Screenshots: `docs/screenshots/farmer-fertilizer-360.png` and `docs/screenshots/farmer-fertilizer-1280.png`; Part 2: `soil-test-dialog-empty-*.png`, `soil-test-dialog-filled-*.png`, and `fertilizer-lcc-*.png` (desktop 1280px / mobile 360px).
