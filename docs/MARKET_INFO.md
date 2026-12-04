# Market Information

**Status:** intentionally not integrated
**Last updated:** 2026-12-03

## Decision

AgroMind does **not** show daily crop prices, demand ratings, or profit/loss estimates. The current UI is an honest market-information panel that links farmers to official sources.

This is deliberate:

- DAM and BBS publish market information, but no stable, licensed, machine-readable feed was confirmed for this project.
- A hardcoded price would be stale and could mislead a farmer.
- A demand rating would require local market data that the project does not have.
- Profit/loss cannot be computed without verified yield and cost data, so the platform never fabricates it.

## Official links

| Source | Publisher | URL | Used for |
| --- | --- | --- | --- |
| Department of Agricultural Marketing (DAM) | Government of Bangladesh | https://dam.gov.bd/ | Official market information |
| Bangladesh Bureau of Statistics (BBS) | Government of Bangladesh | https://bbs.gov.bd/ | Official statistics |

Both links were checked during implementation on 2026-12-03. They open in a new tab; the app does not scrape or cache their contents.

## What the UI says

The Impact tab includes a `Market information` card with:

- a clear `Market prices are not integrated yet` warning;
- an explanation that DAM/BBS publish information but no stable licensed feed is available;
- an honesty note that no daily price or demand rating is shown because it cannot be verified for the farmer's local market;
- direct links to DAM and BBS.

All text is available in Bangla and English.

## What would be required to integrate

1. A written licence or public API terms that permit redistribution.
2. A stable endpoint with commodity, market, unit, date, and quality metadata.
3. A scheduled ingestion job with a visible `retrievedAt` timestamp.
4. A fallback state when the source is stale or unavailable.
5. A review of how the data would be displayed without implying a guaranteed selling price.

Until all five exist, the honest unavailable state remains.
