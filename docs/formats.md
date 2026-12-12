# Data formats — where each is genuinely handled

Round-3 track D. Every format below is handled by real code in this repo;
this page maps format → where, and states the honest limits.

| Format | Where handled | Direction |
| --- | --- | --- |
| Markdown | `GET /api/farms/:id/report.md` (`server/src/routes/formats.routes.ts`, builder `buildFarmReportMarkdown` in `server/src/services/formats.ts`); repo docs/specs | Export (download) |
| HTML | The React SPA itself, incl. the printable farm report page (`client/src/pages/app/farm-report.tsx`, print-to-PDF) and landing `client/index.html` | Rendered |
| Images | Photo disease ID `POST /api/assistant/diagnose` and fertilizer-label OCR `POST /api/assistant/ocr-fertilizer` (jpeg/png/webp data URL, ≤ 2 MB decoded, Gemini vision, never stored); community post photos; verified Wikimedia crop/pest photos in the client | Upload (read once) |
| Audio | Bangla voice question: browser Web Speech API (`SpeechRecognition`, `bn-BD`, `client/src/lib/speech.ts`). Recognition runs in the browser; only the text transcript fills the question box (editable before send) and reaches the server as a normal question labelled `inputSource: "voice_transcript"`. **No audio is uploaded to or stored by AgroMind.** Unsupported browsers hide the mic button. | Browser-side speech-to-text |
| YAML | Scheduler config export `GET /api/formats/scheduler-config.yaml`, validation `POST /api/formats/scheduler-config/validate`, and `SCHEDULER_CONFIG_PATH` file loading (admin-only endpoints). Parser/serialiser: `parseYamlSubset`/`stringifyYamlSubset` in `server/src/services/formats.ts`. Deployment config `render.yaml` is YAML consumed by Render. | Export + import (validate/load) |
| JSONL | Market snapshot export `GET /api/formats/market-snapshot.jsonl` (one crop per line, dated DAM/TCB snapshot, `latestPrice: null` where no board price exists); opt-in eval/benchmark log writer `server/src/services/evalLog.ts` (`EVAL_LOG_PATH`, outcomes only). Writer/parser: `toJsonl`/`parseJsonl` in `server/src/services/formats.ts`. | Export + append log |
| JSON | The REST API itself (all `/api/*` responses), i18n bundles, risk rules (`server/src/risk/riskRules.v1.json`) | Both |

## YAML subset (scheduler config)

The parser intentionally supports only what the scheduler config needs,
and **rejects** anything else with a line-numbered error instead of
guessing:

- nested maps via 2-space indentation, `key: value` scalars
  (string / number / boolean / null, single- or double-quoted strings);
- full-line and trailing ` #` comments, `---` document marker;
- **not** supported: lists, anchors/aliases, block scalars (`|`, `>`),
  tabs, duplicate keys.

Validation (`POST /api/formats/scheduler-config/validate`, admin only)
parses the YAML and checks both cron expressions; it returns the parsed
config with `applied: false` — it never enables or changes the running
scheduler. To apply a config, set `SCHEDULER_CONFIG_PATH` (and/or the
`SCHEDULER_*` env vars, which win over the file) and restart. See
`docs/pipelines.md`.

## JSONL details

- Market export lines carry `key`, `nameEn`, `nameBn`,
  `snapshotRetrievedAt` and `latestPrice` (with source, price date, unit
  and market level) or `null`. Prices are the dated snapshot — never a
  live feed, never invented.
- The eval log appends one JSON object per line (`at`, `event`, outcome
  fields) for scheduler runs and fertilizer-OCR outcomes. It is off
  unless `EVAL_LOG_PATH` is set, and a write failure never breaks a
  request or job.

## Markdown details

`GET /api/farms/:id/report.md` (authenticated, farm-access checked)
downloads `agromind-farm-<id>.md`: farm/district/upazila/crop plus the
latest stored risk snapshot per type as a table. A farm with no computed
snapshot says so plainly — no figures are invented. The HTML twin is the
printable farm report page.
