# Risk Rules v1.0.0

This document describes the only rules that may produce a farmer-facing risk level. The machine-readable source is [`server/src/risk/riskRules.v1.json`](../server/src/risk/riskRules.v1.json). A rule is used only when `verified: true`.

## Data source

All weather inputs come from the NASA POWER daily point API:

`https://power.larc.nasa.gov/api/temporal/daily/point`

Parameters: `T2M_MAX`, `T2M_MIN`, `PRECTOTCORR`, `RH2M`; community `AG`.

- NASA POWER is a reanalysis/gridded product, not an on-farm weather station. The grid is coarse (tens of kilometres), so the output is a location proxy.
- The NASA fill value is read from `header.fill_value` and converted to `null`.
- A day is complete only when maximum temperature, minimum temperature, and precipitation are all present.
- Current risk is evaluated at the latest complete NASA day, not at the wall-clock day.
- Cache lifetime is 6 hours. A stale cache entry may be used only as a labelled fallback; stale data is never presented as fresh.

## Rule summary

| Risk | Crop stage | Metric | Medium | High | Verified |
| --- | --- | --- | --- | --- | --- |
| Heat | Flowering | Daily maximum temperature | — | `>= 33.7 °C` | Yes |
| Heavy rain | All stages | Daily precipitation | `>= 23 mm` | `>= 44 mm` | Yes |
| Cold wave | All stages | Minimum of the trailing 3 daily minimum temperatures | `<= 10 °C` | `<= 6 °C` | Yes |
| Drought | All stages | Consecutive days with `< 1 mm` rainfall | `>= 15 days` | Not defined | Yes |

### Heat

- Threshold: `33.7 °C` at flowering.
- Source: Jagadish et al. (2007), *Journal of Experimental Botany*, <https://doi.org/10.1093/jxb/erm003>.
- Limitation: the threshold is from a controlled experiment, not a Bangladesh field trial. The rule uses gridded daily maximum temperature, not canopy temperature. It is evaluated only at the flowering stage.

### Heavy rain

- Thresholds: `23 mm/day` (moderate) and `44 mm/day` (high).
- Source: Bangladesh Meteorological Department rainfall classification, <https://mdass.bmd.gov.bd/file/2017/08/16/pdf/45043.pdf>.
- Limitation: the rule classifies daily rainfall. It does not model drainage, infiltration, or standing-water depth.

### Cold wave

- Thresholds: trailing three-day minimum `<= 10 °C` (moderate) and `<= 6 °C` (high).
- Sources: BMD cold-wave classification (same PDF as above) and the Met.no cold-spell definition, <https://www.met.no/publikasjoner/met-report/_/attachment/inline/32b59972-2f98-4ada-b60e-208f1eda94f4:7c8fc90c3a1345a0630432f52e61e0f9931abb7d/Met-report-20-2025.pdf>.
- Limitation: BMD declares cold waves over wide areas. The rule applies the threshold to a NASA POWER grid cell as a farm-level proxy.
- Implementation: the rule computes the minimum of the three daily minimum temperatures ending on the evaluation day. All three days must be complete.

### Drought

- Threshold: at least `15` consecutive days with less than `1 mm` rainfall per day.
- Sources: WMO dry-spell definition as summarised by the Trinidad and Tobago Meteorological Service, <https://www.metoffice.gov.tt/climate/drought-policy>, and IRRI's drought fact sheet, <http://www.knowledgebank.irri.org/decision-tools/rice-doctor/rice-doctor-fact-sheets/item/drought>.
- Limitation: this is a **meteorological dry-spell proxy**, not a soil-moisture or agricultural-drought measurement. Irrigation and soil water storage are not modelled.
- Only a moderate threshold is sourced. No high drought threshold is invented.

## Unknown output

The API returns `level: "unknown"` and `score: null` when:

- the rule for that risk type is missing or not verified;
- the crop is not covered by the verified rice rules;
- the crop stage is not covered (heat requires flowering);
- the required trailing weather window is incomplete;
- no complete weather day exists for the period.

An unknown result includes a Bangla reason in the explanation and in `inputs.reason`. It never falls back to a guessed level.

## Score mapping

Scores are categorical, not probabilities:

- `low`: `15`
- `moderate`: the score declared by the matched rule level (`55` in v1.0.0)
- `high`: the score declared by the matched rule level (`85` in v1.0.0)
- `unknown`: `null`

The score is an ordinal display value. It must not be described as a probability or as a measured loss.

## Confidence

Confidence is separate from risk level. It describes the quality of the evidence:

```
confidence = 0.5 * completeness
           + 0.3 * recency
           + 0.2 * spatial
```

- `completeness`: share of complete days in the requested weather range.
- `recency`: `1.0` for 0–1 days old, `0.9` for 2 days, `0.8` for 3 days, `0.6` for 4–7 days, `0.4` for 8–14 days, otherwise `0.2`.
- `spatial`: `0.6`, reflecting the coarse NASA POWER grid.
- A stale cache subtracts `0.1` and caps confidence at `moderate`.
- High: `>= 80`; moderate: `>= 55`; otherwise low.

## Evaluation windows

- Current risk: NASA POWER is requested for the last 45 days ending today (UTC). Evaluation uses the latest complete day and trailing windows.
- Back-test: the requested period must be in the past and at most 366 days. An extra 30 days before the start are fetched as warm-up for trailing windows. Requests are split into 90-day chunks.
- Back-test alerts contain only `moderate` and `high` results. Days without complete data are counted in `daysMissing`, not filled or inferred.

## Change control

- Rules are versioned with the ruleset version (`1.0.0`).
- Every risk snapshot stores `ruleVersion`, `ruleId`, and the source URLs used.
- A rule change requires a new ruleset version and an update to this document.
