# AgroMind Runbook

Operational guide for the live deployment. Written 2026-12-23 from the
repository as it actually is; if this file and the code disagree, the code
wins and this file should be fixed.

- Client (Vercel, PWA): https://agromind-climate-coach.vercel.app
- API (Render, free tier): https://agromind-api-ngj2.onrender.com
- Database: MongoDB Atlas. Optional storage: Neon pgvector, Backblaze B2,
  Upstash Redis (see `docs/storage.md`).

## 1. Is it up? (first checks, in order)

```bash
curl -s https://agromind-api-ngj2.onrender.com/api/health
curl -s https://agromind-api-ngj2.onrender.com/api/system/ai-status
curl -s https://agromind-api-ngj2.onrender.com/api/system/ai-diagnostics
```

- `/api/health` — API process + database readiness.
- `/api/system/ai-status` — which AI/storage subsystems are really
  configured (keyword vs pgvector RAG, B2 vs base64 photos, Redis vs
  memory cache, scheduler/webhooks/external-MCP flags, deployed commit).
  This is the runtime source of truth; never guess from env names alone.
- `/api/system/ai-diagnostics` — recent AI failures (model/status only, no
  secrets) and whether the alternate Gemini key is configured.
- `/api/system/capabilities` — honest registry of implemented technology.

Free-tier reality: the Render instance sleeps when idle, so the first
request after a quiet period can take tens of seconds. That is a cold
start, not an outage. Before any demo, open the site once ~10 minutes
early and log in with the demo account to warm it.

A phone may also show an old PWA build from cache after a deploy; a hard
refresh / incognito window distinguishes that from a real failure.

## 2. Deploying

Deployment is split and both halves build the shared package first. That
order is load-bearing — do not "simplify" it away:

- Render (API): `render.yaml` build command
  `npm ci --include=dev && npm run build --workspace=@agromind/shared && npm run build --workspace=server`,
  start `node server/dist/src/server.js`, health check `/api/health`.
  The Render dashboard build command must match `render.yaml`.
- Vercel (client only): `vercel.json` builds shared, then the client.
  Server-only commits get no Vercel checks; that is expected — verify
  server changes against the live Render API instead.

Before pushing: build shared + server + client and run both test suites
(see `docs/CODEBASE_MAP.md` for exact commands). After pushing, verify
the fetched remote tree builds/tests and the live endpoints above answer
— a green deploy badge alone is not proof.

## 3. Environment variables

- Source of truth: the Zod schema in `server/src/config/env.ts`.
- `server/.env.example` documents every server variable;
  `client/.env.example` documents the one client variable
  (`VITE_API_BASE_URL`, set on Vercel).
- `render.yaml` lists every production variable. Optional ones use
  `sync: false`: Render prompts on blueprint creation and never
  overwrites dashboard values, so syncing the blueprint cannot change
  live behaviour. Unset/blank optional variables keep that subsystem off
  in its honest degraded mode (keyword RAG, base64 photos, memory cache,
  push disabled) — they never crash boot.
- Never set `ADMIN_PASSWORD` in production. It is only for the local
  `npm run seed:admin` script; remove it from any environment after
  seeding. It is deliberately absent from `render.yaml`.
- `PORT` and `RENDER_GIT_COMMIT` are provided by Render automatically.
- Required in production: `MONGODB_URI`, `JWT_SECRET` (long random),
  `CLIENT_URL` (exact Vercel origin, no trailing slash). AI needs
  `LLM_API_KEY`; `GEMINI_API_KEY` is the alternate/fallback key.

Rebuilding the service from scratch: create it from the blueprint, fill
the prompted values from the password manager / provider dashboards, then
confirm `/api/system/ai-status` reports the expected modes (a rebuilt
service missing `DATABASE_URL`/`REDIS_URL`/`B2_*` silently runs in
degraded mode — ai-status is how you notice).

## 4. Secrets: leak response and rotation

CI runs `node scripts/check-secrets.mjs` on every push/PR (also
`npm run check:secrets` locally). It catches high-confidence shapes
(Google/AWS/GitHub/Slack keys, private-key blocks, database URLs with
passwords, hardcoded secret assignments). Additionally, the repository
owner should enable GitHub native secret scanning + push protection
(GitHub repo → Settings → Code security) — that is a settings toggle,
not something code can switch on.

If a secret is ever committed or shared: treat it as compromised.
Rotate first, then remove it from the repo — deleting the line does not
un-leak it.

- Gemini key: create a new key in Google AI Studio, set `LLM_API_KEY`
  (and/or `GEMINI_API_KEY`) on Render, redeploy, verify
  `/api/system/ai-diagnostics`, then delete the old key.
- `JWT_SECRET`: changing it logs out every user (all tokens invalid).
  Do it deliberately, announce it, and expect re-logins.
- `MONGODB_URI` password: rotate the Atlas database user password,
  update Render, redeploy, check `/api/health`.
- B2 / Neon / Upstash / VAPID keys: rotate in the provider dashboard,
  update the matching Render variables, redeploy, check ai-status.
  Rotating VAPID keys invalidates existing push subscriptions.
- Super admin: `SUPER_ADMIN_EMAIL` controls promotion; changing it does
  not demote an already-promoted account — check the user record too.

## 5. Common incidents

**Site loads, everything is slow once, then fine.** Render cold start.
Warm it before demos; nothing to fix on the free tier.

**AI answers fall back to source-only/template, or diagnosis errors.**
Check `/api/system/ai-diagnostics` for the failing model/status. Known
causes: Gemini quota exhausted (free tier; the alternate key helps only
if it is a different Google project), a retired model name left in
`LLM_MODEL` (the fallback chain in `server/src/services/llm.ts` skips
retired models automatically), or the key missing/invalid. Never
"fix" this by inventing answers — the honest fallback is by design.

**Photos upload but community images break.** Check ai-status storage
mode. With B2 configured, photos are presigned URLs from a private
bucket; without it they are base64 in MongoDB (which fills the free
512 MB cluster fast — another reason B2 stays configured).

**Market prices look old.** They are a dated DAM/TCB snapshot, not a
live feed, by design. Updating means editing
`server/src/data/marketData.ts` from the official boards with source,
date, unit and market level on every entry, then deploying. Never
invent a price to make the board look fresh.

**A user is locked out / forgot password.** There is no email reset.
The user sends a reset request from the login page; an admin issues a
temporary password from the admin panel and the user must change it on
login. Verify identity through a channel you trust before issuing —
a reset request alone is not proof of identity.

**Deploy broke the API.** Check Render logs first (env validation fails
fast with a named variable). Roll back by redeploying the previous
commit from the Render dashboard; then fix forward locally with the
full build/test/remote-tree verification before pushing again.

## 6. Backups — honest state

There is currently **no proven, restore-tested backup** of the Atlas
database, Neon vectors, or B2 photos. Do not claim otherwise. Before
any paying pilot: enable/verify Atlas backups for the cluster tier in
use, take a manual dump, and actually restore it into a scratch
database once to prove the path works. Knowledge-base vectors can be
re-ingested (`npm run storage:ingest-vectors --workspace=server`), and
curated data (districts, market snapshot, pest rules) lives in git.

## 7. Routine checks

- Daily: health + ai-status + ai-diagnostics (automated silent checks
  already alert on failure; a human glance after any deploy).
- Weekly: DAM/TCB boards for new market prices (preview + approval
  before editing data); Dependabot PRs (review, never auto-merge major
  bumps); free-tier quotas (Gemini, Render hours, Atlas storage,
  Upstash commands, Neon compute).
- Monthly: dependency audit, model-name validity (Google retires
  models), env inventory drift (`env.ts` vs `.env.example` vs
  `render.yaml`), and this runbook.
