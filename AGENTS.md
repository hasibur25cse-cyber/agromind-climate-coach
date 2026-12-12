# AGENTS.md — AgroMind Climate Coach

Instructions for AI coding agents (and humans) working in this repository.
This file follows the [AGENTS.md](https://agents.md) convention. The binding
project rules live in [`PROJECT_RULES.md`](./PROJECT_RULES.md); this file is
the operational summary. If the two ever disagree, `PROJECT_RULES.md` wins.

## Project overview

**AgroMind Climate Coach** is a Bangla-first farming platform for Bangladeshi
farmers, built as a final-year project. One platform where a farmer stores
crop information, plans cultivation, gets AI advice, receives weather-risk
warnings, and does complete farm management.

- Live client (Vercel, client only, PWA): https://agromind-climate-coach.vercel.app
- Live API (Render): https://agromind-api-ngj2.onrender.com
- Users: `farmer`, `officer` (agriculture extension officer), `admin`
  (super-admin promoted via the `SUPER_ADMIN_EMAIL` environment variable).

### Implemented features (real, live)

- **My Crops** — per-crop cards, detail page, care history, disease/pest
  risk, Smart Alerts, AI recommendation, with the disclaimer
  "এটি আনুমানিক হিসাব — বাস্তব পূর্বাভাস নয়" (estimate, not a real forecast).
- **AI Agriculture Assistant** — agriculture-only, separate UI, 5 Quick
  Actions (new crop advice, fertilizer/irrigation calculation, disease ID,
  weather & risk, care schedule), synced with My Crops. Gemini-backed with
  agentic intent routing, contextual + corrective retrieval over a curated
  knowledge base, and a grounding self-check (LangGraph pipeline by
  default). **No Graph RAG — never claim it.** pgvector/embeddings code
  exists but is env-gated and unprovisioned (keyword retrieval is the
  live default); see `docs/storage.md`.
- **Crop market ("ফসলের বাজার")** — verified, dated price snapshot from
  official DAM/TCB boards plus BBS seasonality. It is a snapshot, **not a
  live feed** (no official live price API exists). See
  `specs/001-crop-market/spec.md`.
- **Photo disease ID** — `POST /api/assistant/diagnose`, Gemini vision
  constrained in code to the verified pest/disease list; unclear photos get
  an honest "unclear" result; no pesticide names or doses. See
  `specs/002-photo-disease-id/spec.md`.
- **Weather & risk** — NASA POWER pipeline for risk surfaces (risk types are
  exactly `heat`, `heavy_rain`, `drought`, `cold_wave`); 7-day Open-Meteo
  forecast card with a browser-direct fallback (Render egress can be
  blocked by Open-Meteo). BMD has no stable API: homepage link plus a
  manually updated warning banner (i18n key `dashboard.bmdWarning`, empty =
  hidden).
- **Crop recommendation (ML)** — RandomForest trained on the public
  SPAS-Dataset-BD (64 districts, 73 crops, Kharif 1 / Kharif 2 / Rabi;
  99.88% exact-match on the dataset). Verified behaviour: the model
  memorises dataset profiles, so it is served as a **district + season
  lookup of recorded crops** and must **never be fed live weather**.
- **Yield prediction** — BBS Yearbook of Agricultural Statistics 2025,
  Table 2.1.1 (2024-25 kg/acre, 14 crops). Paddy excluded (no verified
  milling ratio); income shown only where a dated board price exists for
  the same form.
- **Farm NDVI chart** — MODIS observations; gaps stay gaps (no interpolation
  presented as data).
- **Community** — posts, verified-officer badge (live `officerApproved`
  flag), officer/admin pinned posts, district-scoped search; video is
  external URL only.
- **Farm expense–income ledger** (owner writes, officer/admin read),
  **Web Push** notifications (officer reply + district officer-advice;
  env-gated by VAPID keys, honest unconfigured state), **farm report
  print-to-PDF**, government incentive information, admin dashboard.

## Repository structure

```
client/   React + Vite + TypeScript PWA. Bangla-first i18n
          (client/src/i18n/bn.json + en.json). Theme colours are HSL CSS
          variables in client/src/styles/globals.css.
server/   Express + Mongoose + JWT + Zod API. Routes in server/src/routes/,
          services in server/src/services/, curated data in server/src/data/
          (marketData.ts, marketHistory.ts, pestRisks.ts, yieldData.ts,
          fertilizerRules.ts, districts.ts, cropLookup.ts, ...).
shared/   Shared TypeScript types (@agromind/shared).
docs/     API contract, deployment, data-source and safety documents.
specs/    Spec-Kit style feature specifications (see specs/constitution.md).
```

Crop stages are exactly `sowing | vegetative | flowering | ripening |
harvest`. District data: 64 districts + 495 upazilas, all-Bangla names in
Bangla fields (regression-tested in `server/tests/districts.test.ts`).

## Commands

```bash
npm install                 # npm workspaces: shared, server, client
npm run dev                 # server + client together (concurrently)
npm run build               # build all workspaces (tsc + vite build)
npm test                    # test all workspaces (vitest)
npm run lint                # tsc --noEmit per workspace
```

Per workspace: `npm run build --workspace=client`,
`npm run test --workspace=server`, etc.

**Server tests on this VM** need a writable temp dir and a longer timeout
(in-memory MongoDB):

```bash
TMPDIR=~/workspace/.tmp-mongo npx vitest run --testTimeout=60000   # in server/
```

Deployment: Vercel deploys the **client only** — server-only commits get no
Vercel checks (expected, not a failure); verify server changes against the
live Render API. Client commits do get Vercel statuses.

## Hard rules

1. **No fabricated data, ever.** No invented prices, yields, thresholds,
   testimonials, history, or statistics — in code, seed data, UI, or docs.
   If real data is unavailable, show an honest empty state. Every figure
   carries source, date, unit, and confidence where applicable. (See
   `.claude/skills/agromind-data-honesty/SKILL.md`.)
2. **Additive changes.** Extend; do not remove or silently change existing
   behaviour, routes, or data shapes. New features must not regress old ones.
3. **Env-gated integrations.** Anything needing keys (Gemini, VAPID push,
   super-admin email) must degrade honestly when unconfigured — a clear
   "not configured" state, never a fake success.
4. **i18n parity.** Every user-facing string goes in both
   `client/src/i18n/bn.json` and `en.json`; key counts must match. Bangla
   is the default; no hardcoded UI strings, no English/mixed text in Bangla
   fields.
5. **Verify-then-push.** Build + full test suites green locally; after
   pushing, independently verify the remote tree (fetch, diff, build, test
   the fetched tree) and the live deployment before declaring done. Never
   trust a push report's deployment claim. (See
   `.claude/skills/verify-then-push/SKILL.md`.)
6. **Boot the built server after adding a server dependency.** Mocked tests
   cannot catch import-shape crashes (learned the hard way: web-push v4 has
   no default export). Run `node dist/src/server.js` once locally before
   pushing any new server dependency.
7. **Secret hygiene.** Never print, log, or commit secret values
   (`server/.env`, API keys, tokens). Report presence/absence by name only.
8. **Honest capability claims.** Claim only what is implemented: agentic
   routing + contextual/corrective retrieval + grounding self-check are
   real. Since 2026-12-12 the tree also contains: MCP server (/mcp +
   stdio), LangGraph/Mastra/Google ADK agents, an Ollama local-LLM
   provider (production stays Gemini), and env-gated pgvector/B2/Redis
   storage (unprovisioned; zero-env defaults unchanged). Graph RAG and
   fine-tuning are still NOT implemented and must not be claimed;
   env-gated backends must be described as unprovisioned until their
   env vars are actually set. `GET /api/system/ai-status` is the
   runtime source of truth.
9. **Design authenticity.** Agriculture-green theme, light compact page
   banners, documentary Bangladeshi farming imagery (licence-verified,
   credited), no AI-gradient/glow look. Design changes are previewed and
   approved before going live, and apply to farmer, officer, and admin
   inner pages alike.
