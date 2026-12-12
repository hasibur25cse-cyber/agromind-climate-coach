# Automated flows (pipelines)

Round-3 track D. AgroMind has an **in-server scheduler**
(`server/src/services/scheduler.ts`) for two automated flows. It is
**env-gated and OFF by default** — with no scheduler env vars set, server
behaviour is exactly as before.

## Enabling

| Env var | Default | Meaning |
| --- | --- | --- |
| `SCHEDULER_ENABLED` | _(off)_ | `true` (or `1`) starts the scheduler at boot. |
| `SCHEDULER_TIMEZONE` | `Asia/Dhaka` | Timezone cron expressions are evaluated in. |
| `SCHEDULER_RISK_CRON` | `0 6 * * *` | Risk-alert job schedule (daily 06:00 Dhaka). |
| `SCHEDULER_MARKET_CRON` | `30 9 * * 1` | Market board-check schedule (Mon 09:30 Dhaka). |
| `SCHEDULER_RISK_COOLDOWN_HOURS` | `24` | Min. hours before the same farm + risk type alerts again. |
| `SCHEDULER_CONFIG_PATH` | _(unset)_ | Optional YAML config file (see below); env values win over the file. |
| `EVAL_LOG_PATH` | _(unset)_ | Optional JSONL eval/benchmark log path (outcomes only). |

Cron expressions are standard 5-field (`minute hour day-of-month month
day-of-week`), supporting `*`, lists (`1,15`), ranges (`1-5`) and steps
(`*/15`). When both day-of-month and day-of-week are restricted, either
matching fires the job (standard cron rule). The runner ticks every 30 s,
fires each job at most once per matching minute, and never overlaps a job
with itself. An invalid cron expression in the YAML file falls back to
defaults (disabled) with a log warning — it never crashes boot. An invalid
env cron expression fails scheduler start loudly in the log at boot; fix
the value and restart.

### YAML config file

```yaml
scheduler:
  enabled: true
  timezone: Asia/Dhaka
  riskCooldownHours: 24
  maxFarmsPerRun: 500
  jobs:
    riskAlert:
      cron: "0 6 * * *"
    marketCheck:
      cron: "30 9 * * 1"
```

The supported YAML subset is documented in `docs/formats.md`. Admins can
export the live config (`GET /api/formats/scheduler-config.yaml`) and
validate a candidate file without applying it
(`POST /api/formats/scheduler-config/validate`).

## Job 1 — risk-alert (`scheduler_risk_alert`)

On schedule, for each farm (capped by `maxFarmsPerRun`, default 500):

1. Recompute climate risk from the real NASA POWER pipeline
   (`getWeatherRange` + `evaluateLatestRisks`; risk types are exactly
   `heat`, `heavy_rain`, `drought`, `cold_wave`) and store the snapshots,
   exactly like a manual risk refresh.
2. For each **high**-level risk, push-notify the farm owner via the
   existing Web Push service (deep link to the farm's risk tab), unless
   the same farm + risk type already alerted inside the cooldown window
   (dedupe check against the audit log).
3. Audit: one `scheduler_risk_alert` entry per alert sent (with push
   configured/sent counts) and one `scheduler_risk_run` summary per run
   (farms checked/failed, high risks, alerts sent/suppressed).

Push still requires the VAPID keys; without them alerts are recorded in
the audit log with `pushConfigured: false` and nothing is sent — the same
honest unconfigured state as officer-reply push. A farm whose weather
fetch fails is counted and skipped; it never blocks other farms.

## Job 2 — market board-check (`market_board_check_due`)

On schedule, records a **"board check due"** audit entry with the current
dated snapshot's provenance (`snapshotRetrievedAt`, priced-crop count,
latest board price dates) and `requiresHumanApproval: true`.

This job is deliberately a skeleton: it **never fetches boards, computes
price diffs, or edits prices**. Market prices are a verified, dated
DAM/TCB snapshot (no official live price API exists) and only change
through the human-approved weekly refresh. The scheduled entry is the
reminder that a human should verify the boards and approve any update.

## Eval log

With `EVAL_LOG_PATH` set, job runs and fertilizer-OCR outcomes are also
appended as JSON Lines (one JSON object per line) for offline
benchmarking/diffing. Events carry outcomes only — never photos, audio,
question text, or secrets. See `docs/formats.md` (JSONL).
