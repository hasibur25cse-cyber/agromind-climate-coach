# Feature Specification: Crop Market (ফসলের বাজার)

**Status**: Implemented and live (Round 2, Phase B; price-history card and
dashboard market card added in the improvement tracks).
**Data**: `server/src/data/marketData.ts`, `server/src/data/marketHistory.ts`;
**API**: `server/src/routes/market.routes.ts` (`/api/market/crops`, crop detail).

## Overview

Farmers see crop prices from official Bangladeshi boards — the Department
of Agricultural Marketing (DAM) daily Dhaka retail/wholesale board and the
Trading Corporation of Bangladesh (TCB) daily retail list — plus BBS
seasonality context. There is **no official live price API**, so the market
is a verified, dated snapshot that is refreshed through an approved weekly
process. It is never presented as live.

## User stories

1. As a farmer, I want to see the latest official board price for my crop,
   with its source and date, so I can judge a trader's offer.
2. As a farmer, I want seasonal context (when prices typically rise/fall
   around harvest) so I can time selling.
3. As a farmer, I want a price-history chart so I can see how the board
   price has moved since tracking began.
4. As a farmer, I want a compact "আজকের বাজার" (today's market) card on my
   dashboard for key crops (rice, potato, onion, lentil, chilli).
5. As an officer/admin, I want the same dated figures so my advice matches
   what farmers see.

## Functional requirements

- **FR-1** Every served price carries `source`, `sourceUrl`, `priceDate`
  (the date printed by the source), `unit`, and market level
  (`retail` | `wholesale`). A price is never displayed without them.
- **FR-2** Crops absent from the published boards (paddy grain, wheat
  grain, maize, jute, mustard seed, tomato) have `latestPrice: null`;
  only seasonal / farm-gate notes are served. No price is invented.
- **FR-3** Processed forms (atta for wheat, mustard oil for mustard) are
  served as clearly labelled `relatedEntries`, never as the crop's own
  price. Milled-rice retail/wholesale per-kg figures are never mixed with
  paddy farm-gate per-quintal figures.
- **FR-4** Seasonal estimates are indicative bands derived from the BBS
  harvest-cycle pattern, flagged `isEstimate: true` with a method note and
  confidence label. They are not measured forecasts.
- **FR-5** Board outliers far outside the other boards are excluded from
  served entries and the exclusion is disclosed in the crop's data notes
  (precedent: DAM ticker green-chilli Tk 218–237, 2026-12-07).
- **FR-6** Price history contains only real dated board points. It was
  seeded with one real DAM Dhaka-board point (25 Nov 2026) for each of the
  7 priced crops; new points are appended only by the approved weekly
  refresh, in the same commit as the snapshot update.
- **FR-7** The weekly refresh collects DAM/TCB board prices, produces a
  diff for human approval, and never edits data or pushes without that
  approval.
- **FR-8** Import/export context is qualitative only (Bangladesh Bank /
  BBS trade pattern; EPB export statistics), with no asserted live
  per-crop tonnage or value.
- **FR-9** All UI text is i18n-externalised with bn/en parity; the
  dashboard card labels figures as latest government-board prices with
  unit and price date, not live prices.

## Acceptance criteria

- [x] `GET /api/market/crops` returns priced crops with source, date, unit,
      and level; unpriced crops return `latestPrice: null`.
- [x] Crop detail shows seasonal notes, related processed-form entries
      (labelled), and the price-history card with only real dated points.
- [x] Dashboard "আজকের বাজার" card shows rice/potato/onion/lentil/chilli
      with unit + price date and a not-live label.
- [x] No figure anywhere lacks provenance; estimates are flagged.
- [x] Weekly refresh produces an approval diff and makes zero changes when
      boards are unchanged (verified on first run, 2026-12-10).

## Non-goals / honest limitations

- No live or real-time prices (no official API exists).
- No per-crop production-cost table for non-paddy crops (no public source;
  costs are not invented). Paddy cost anchor: BBS Agriculture Sample
  Census 2020 (year-labelled) and government procurement price.
- Movers/trend indicators are deferred until real history accumulates.
