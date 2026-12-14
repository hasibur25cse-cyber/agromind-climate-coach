# AgroMind workflows (Prefect)

## Weekly market-price refresh check — `prefect_market_refresh.py`

AgroMind's crop-market prices are a **dated, verified snapshot** from the
DAM (Department of Agricultural Marketing) daily Dhaka board and the TCB
daily retail list. There is no official live price API, so prices are
refreshed by hand with a human approval gate.

This [Prefect](https://www.prefect.io/) flow automates the *check*, never
the publishing:

1. **Load snapshot** — parses the currently served entries from
   `server/src/data/marketData.ts` (read-only).
2. **Fetch boards** — one request each to dam.gov.bd, market.dam.gov.bd and
   the TCB list republication; records reachability and whether each
   snapshot item still appears. No retry loops, no invented prices: an
   unreachable board is reported as unreachable and the old dated snapshot
   stays in place.
3. **Diff/preview report** — writes `workflows/output/market-refresh-<date>.md`
   and `.json` with every price's source, date, unit and market level.
4. **Human approval gate** — the flow stops at `PENDING_HUMAN_APPROVAL`.
   It never edits `marketData.ts`. Approved updates go through the normal
   verify-then-push process, appending a dated history point in the same
   commit; changes over 40% are flagged as possible outliers for review.

### Run

```bash
pip install prefect            # orchestration (optional but preferred)
python workflows/prefect_market_refresh.py
```

Without Prefect installed the same file runs as plain Python (identical
logic, no orchestration) — useful for a quick local check.

### Schedule (Prefect)

```bash
prefect deploy workflows/prefect_market_refresh.py:weekly_market_refresh_check \
    --name weekly-market-refresh --cron "0 11 * * 1" --timezone Asia/Dhaka
```

### Honest limits

- Board HTML has no stable machine-readable format, so the flow checks
  reachability/item presence and leaves figure-by-figure comparison to the
  human reviewer — by design, so no price is ever machine-invented.
- Production scheduling today is the in-process server scheduler plus a
  weekly human-approved refresh; this Prefect flow is the orchestrated
  check/report step and can be deployed on any Prefect worker.
