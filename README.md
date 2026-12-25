# AgroMind Climate Coach (এগ্রোমাইন্ড ক্লাইমেট কোচ)

> A Bangla-first climate-risk advisory platform for farmers in Bangladesh.
> Operating principle: **Risk → Action → Proof**.

---

## Current Status (2026-12-21)

- **Live:** client (Vercel, PWA) https://agromind-climate-coach.vercel.app · API (Render) https://agromind-api-ngj2.onrender.com · health: https://agromind-api-ngj2.onrender.com/api/health (free tier — first request after idle can take ~20 s to wake).
- **Implemented:** My Crops (per-crop cards, care history, disease/pest risk, Smart Alerts), Bangla-first AI assistant (agentic routing, contextual + corrective retrieval, grounding self-check; photo disease ID giving a possible diagnosis informed by verified pest data (other photos analysed too, uncertainty shown); fertilizer-sack OCR), NASA POWER weather + four verified risk rules (`heat`, `heavy_rain`, `drought`, `cold_wave`), 7-day Open-Meteo forecast with freshness badge, dated DAM/TCB market-price snapshot (source + date on every price, never a live feed claim), crop recommendation as district+season lookup (64 districts / 503 upazilas), BBS-based yield estimate (paddy excluded), MODIS NDVI chart, expense–income ledger, community + marketplace, officer messaging with response-time stats for admins, Web Push (env-gated by VAPID keys), farm report print-to-PDF, admin dashboard (incl. client-error reports), WhatsApp sharing of AI answers / market prices / officer advice, per-user assistant chat history on-device, and CI (GitHub Actions: client typecheck+ESLint+tests+build, server build+tests) with Dependabot.
- **Honesty rules:** no fabricated data or testimonials; proposed pilot pricing on the landing page is labelled proposed (no paying customers yet); Graph RAG / fine-tuning are NOT implemented and never claimed; env-gated backends (pgvector, B2, Redis, VAPID) degrade honestly when unconfigured.
- **Tests:** 296 client tests (54 files) and 910 server tests (94 files) — see Verification below. Server tests need a writable `TMPDIR` and `--testTimeout=60000` (in-memory MongoDB).

---

## Overview

Bangladesh is among the most climate-vulnerable countries in the world. Farmers face erratic heat, heavy rain, drought, and cold spells during critical crop stages. AgroMind connects real meteorological data to grounded farming decisions:

1. **Risk:** ingests NASA POWER agro-climatology data and computes hyper-local risk with versioned, cited rules.
2. **Action:** retrieves only verified agronomic passages and returns concise Bangla advice with citations, confidence, and a plain-language explanation. If the language model is unavailable, verified source text is returned verbatim and confidence is lowered.
3. **Proof:** replays historical weather in a back-test and records only real advice served and real farmer feedback in the impact ledger.

## Non-Negotiable Rules

1. **Zero fabricated data.** No fake numbers, farmers, testimonials, or outcomes. Unavailable data produces an honest empty state.
2. **Explicit provenance and confidence.** Every risk and recommendation carries a source, timestamp, and confidence label.
3. **Verified agronomic knowledge only.** Unverified chunks stay `needs_verification` and are never shown to farmers.
4. **Bangla-first localization.** Bangla is the default; English is secondary. UI strings live in i18n bundles.
5. **Security by default.** No secrets in source, strict validation, least-privilege roles, rate limiting, and secure cookies.
6. **Farmer data sovereignty.** Explicit consent, full JSON export (`/api/me/data-export`), and irrevocable account deletion (`DELETE /api/me`).
7. **Modular and tested architecture.** Typed contracts in `/shared`; Vitest across server and client.

## Architecture

```
agromind-climate-coach/
├── client/                 React + Vite + TypeScript SPA
│   ├── public/             manifest, service worker, icons
│   └── src/                pages, components, i18n, API hooks
├── server/                 Node.js + Express + Mongoose API
│   ├── src/config/         fail-fast env loader, DB, logger
│   ├── src/models/         Mongoose schemas and indexes
│   ├── src/risk/           versioned rule JSON and engine
│   ├── src/services/       NASA POWER, retrieval, advice, back-test
│   └── src/scripts/        seedAdmin, seedKnowledge
├── shared/                 shared TypeScript domain models and DTOs
├── docs/                   API, assumptions, risk rules, knowledge base,
│                           rotation intelligence, deployment, roadmap,
│                           Lighthouse reports
└── package.json            npm workspace orchestrator
```

## Quickstart

### Prerequisites

- Node.js 20+
- npm 10+
- MongoDB Atlas cluster or local MongoDB

### Install

```bash
npm install
```

### Environment

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

Required server variables include `MONGODB_URI`, `JWT_SECRET`, `CLIENT_URL`, and `ADMIN_EMAIL` / `ADMIN_PASSWORD` for seeding. See `server/.env.example` for the full list and diagnostics. Never commit `.env` files.

### Seed and run

```bash
npm run seed:knowledge --workspace server
npm run seed:admin --workspace server
npm run dev
```

- Client: `http://localhost:5173`
- API: `http://localhost:5000`
- Health: `http://localhost:5000/api/health`

### Production build

```bash
npm run build
NODE_ENV=production node server/dist/src/server.js
```

The client build is emitted to `client/dist`. In production, serve the SPA and API from the same origin and proxy `/api` to the API process. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Scripts

| Script | Command | Purpose |
| :--- | :--- | :--- |
| Development | `npm run dev` | Run API and Vite dev server together |
| Test | `npm test` | Run all server and client Vitest suites |
| Lint / typecheck | `npm run lint` | Type-check all workspaces |
| Build | `npm run build` | Build shared, server, and client |
| Seed admin | `npm run seed:admin --workspace server` | Create/check the configured admin |
| Seed knowledge | `npm run seed:knowledge --workspace server` | Upsert verified sources and chunks |

## Auth, Cookies, and CORS

- JWT is sent in an `httpOnly`, `sameSite=lax` cookie named `token`; `secure` is enabled when `NODE_ENV=production`. Browser clients may also use `Authorization: Bearer <token>`.
- Passwords use bcrypt with cost 12. Registration requires `consent.dataProcessing=true`.
- `CLIENT_URL` accepts a comma-separated allowlist. In development, localhost origins are also accepted. Disallowed origins are rejected by the CORS callback.
- `pino-http` logs request method, URL, status, response time, and request id only. It does not log cookies or authorization headers; `/api/health` is excluded from request logs.

## Verification

```bash
npm run lint
npm test
npm run build
```

Client: 296 tests across 54 files; server: 910 tests across 94 files (run with `TMPDIR=~/workspace/.tmp-mongo npx vitest run --testTimeout=60000` inside `server/`). Production builds for shared, server and client must all pass; boot the built server once after adding a server dependency. Lighthouse reports are in `docs/lighthouse-*-mobile.report.{json,html}`. See [docs/ASSUMPTIONS.md](docs/ASSUMPTIONS.md) for scope and limitations.

## Documentation

- [API contract](docs/API_CONTRACT.md)
- [Assumptions and verification](docs/ASSUMPTIONS.md)
- [Risk rules](docs/RISK_RULES.md)
- [Knowledge base](docs/KNOWLEDGE_BASE.md)
- [Crop Rotation Intelligence](docs/ROTATION_INTELLIGENCE.md)
- [Fertilizer Safety](docs/FERTILIZER_SAFETY.md)
- [Market Information](docs/MARKET_INFO.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Roadmap](docs/ROADMAP.md)
- [Submission package](docs/SUBMISSION.md)
- [Team structure](docs/TEAM.md)
- [Requirements checklist](docs/REQUIREMENTS_CHECKLIST.md)
