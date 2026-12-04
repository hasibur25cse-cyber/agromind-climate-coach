# AgroMind Climate Coach (এগ্রোমাইন্ড ক্লাইমেট কোচ)

> A Bangla-first climate-risk advisory platform for farmers in Bangladesh.
> Operating principle: **Risk → Action → Proof**.

---

## Current Status (2026-11-11)

- **Implemented:** NASA POWER weather ingestion, four verified risk rules (`heat`, `heavy_rain`, `drought`, `cold_wave`), stage-aware retrieval over **48 seeded knowledge chunks** (46 verified, 2 needs_verification), grounded advice with `source_fallback`, retrieval-constrained agriculture Q&A with citations and chemical-dose escalation, Crop Rotation Intelligence (12 verified crops with FAO-56 Kc, free-text crop entry, verified rotation options, FAO-56 water budgets, real 1981→yesterday NASA POWER history, optional MODIS NDVI with an observation chart, multi-year stress tests, four-axis scorecard, hypothetical rainfall/temperature scenarios that are never persisted, bilingual local-verification reminders, evidence cards, JSON export), Fertilizer Compatibility & Safety (15 selectable verified products, free-text unknown fallback, verified pair/application rules, betel-leaf guidance from AIS/BAMIS, optional structured soil tests, a manual LCC interpretation tool, a separate FRG 2024 fertiliser-dose panel with kg/ha nutrient ranges and urea/TSP/MOP arithmetic equivalents, audit-log visibility), an honest market-information panel linking DAM/BBS without invented prices or demand ratings, an Advice tab with three sub-tabs (officer advice with an audited officer-only composer, automated analysis, and farmer-only private notes), case/Bangla-aware officer district scoping, back-test, impact ledger, farmer/officer/admin roles, a real admin dashboard (`/admin`) with platform health, stats, pending-officer approval, and an audit feed, data export and account deletion, PWA shell, the public `/about-ai` methodology page, self-hosted subsetted fonts, and immediate advice rendering with reserved layout space.
- **Verified locally:** `npm run lint`, `npm test` (218 tests), and production builds pass; the production server serves the SPA with fallback and returns `/api/health` `200` with MongoDB connected; Chrome reports no PWA installability errors and the cached `/offline` shell works.
- **Mobile Lighthouse (single post-fix run, simulated Slow 4G):** landing **72** performance / 100 accessibility / 100 best practices / 100 SEO (CLS 0.031); dashboard **95** / 100 / 100 / 100 (CLS 0); advice **88** / 100 / 100 / **63** SEO (CLS 0); admin dashboard **60** / 94 / 100 / 100. Reports are in `docs/lighthouse-*-mobile.report.{json,html}`.
- **Not deployed:** a git repository now exists locally, but there is no remote, hosting credential, or deployment CLI. No public URL exists; see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
- **Known gaps:** cyclone/wind is intentionally not implemented; landing mobile performance is 72 and admin mobile performance is 60 against a ≥80 target; 9 dependency advisories remain (6 moderate, 1 high, 2 critical) and all published fixes require breaking major upgrades. See [docs/ROADMAP.md](docs/ROADMAP.md) and [docs/ASSUMPTIONS.md](docs/ASSUMPTIONS.md).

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

Current local result: 218 tests pass (187 server, 31 client) across 33 suites; production build is clean. Lighthouse mobile reports (simulated Slow 4G) are in `docs/lighthouse-*-mobile.report.{json,html}`, including the admin dashboard report. See [docs/ASSUMPTIONS.md](docs/ASSUMPTIONS.md) for scope and limitations.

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
