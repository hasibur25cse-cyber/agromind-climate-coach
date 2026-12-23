# Deployment Guide — AgroMind Climate Coach

> **Current operations live in [`RUNBOOK.md`](./RUNBOOK.md)** (live URLs,
> health checks, env inventory, incidents) and
> [`CODEBASE_MAP.md`](./CODEBASE_MAP.md). The platform IS deployed
> (Vercel client + Render API). The historical status note below is kept
> for the manual deployment path it documents; its "not deployed" claim
> and env tables are superseded — `render.yaml` + `server/.env.example`
> are the env inventory.

## Status (historical, 2026-10-24)

**Not deployed.** As of 2026-10-24 there is no public URL, hosting account, or deployment credential in this environment. No `vercel`, `netlify`, `railway`, `flyctl`, `render`, or `gh` CLI was available. A local git repository now exists with one initial commit, but it has **no remote**, so it cannot be pushed to a hosting provider from here. This document describes the verified manual deployment path; it does not claim that a deployment has happened.

The repository is prepared for a split deployment (Vercel frontend + Render backend + GitHub source) via `vercel.json`, `render.yaml`, environment-aware cross-origin cookies, and `CLIENT_URL`/`VITE_API_BASE_URL` wiring. See **Split deployment** below. No account, service, or URL has been created from here.

Production static serving is implemented in `server/src/app.ts`: when `NODE_ENV=production`, the API process serves `client/dist`, sets no-cache headers for `index.html`/`sw.js`/`manifest.webmanifest`, sets immutable caching for hashed assets, and falls back to `index.html` for non-API routes. `server/tests/spaFallback.test.ts` covers this behaviour, so a single Node process can host both the SPA and the API.

The application was verified locally in production mode:

- `NODE_ENV=production PORT=5055 node server/dist/src/server.js`
- `GET /api/health` returned `200` with `database.status = "connected"`.
- A request carrying `Authorization` and `Cookie` headers produced a request log without either header value.
- The client production build was served by `vite preview` and passed PWA installability and offline-shell checks.

## Architecture

Two topologies are supported. Choose one and keep the corresponding variables consistent.

### Option A — same origin (single Node process)

Deploy three pieces:

1. **API process:** Node.js 20+ running `server/dist/src/server.js`. In production this process also serves the SPA from `client/dist`.
2. **Static SPA:** files from `client/dist` (served by the API process, or by a reverse proxy in front of it).
3. **Database:** MongoDB Atlas (or another MongoDB deployment) with network access from the API host.

Serve the SPA and API from **the same origin** and proxy `/api` to the API process. This keeps the `httpOnly` cookie first-party and matches the production client's `VITE_API_BASE_URL=/api`.

```
https://your-domain.example
├── /                  -> client/dist (SPA fallback to index.html)
├── /assets/*          -> client/dist/assets/*
├── /sw.js             -> no-cache, served from client/dist
├── /manifest.webmanifest
└── /api/*             -> reverse proxy to 127.0.0.1:5000
```

### Option B — split origin (Vercel frontend + Render backend)

Frontend on Vercel (`https://<project>.vercel.app`), API on Render (`https://<service>.onrender.com`), source on GitHub. The origins differ, so the auth cookie becomes cross-site and must be configured as described in **Split deployment** below. The repository contains `vercel.json` and `render.yaml` for this topology.

## Split deployment: Vercel frontend + Render backend

This section is the complete split-deployment checklist. The remaining numbered sections in this document describe the same-origin option; use them for build commands, seeding, security headers, and smoke tests, but ignore the reverse-proxy and static-serving instructions when using Vercel + Render.

### Round-trip of the auth cookie (read this before debugging a 401)

The JWT is stored in an `httpOnly` cookie called `token`. A browser will not send or store that cookie across two different sites unless **all** of the following are true:

1. The cookie is set with `SameSite=None` **and** `Secure` together. `SameSite=None` without `Secure` is rejected outright; `Secure` requires HTTPS.
2. The API answers CORS with `Access-Control-Allow-Credentials: true` and an exact allowed origin (not `*`).
3. The browser request uses credentials (`credentials: "include"` for `fetch`, `withCredentials: true` for axios).

`server/src/routes/auth.routes.ts` sets `sameSite: "none", secure: true` when `NODE_ENV=production` and keeps the previous `sameSite: "lax", secure: false` in development. Logout clears the cookie with the same attributes, otherwise the browser keeps the old cookie. CORS reads its allowlist from `CLIENT_URL` (comma-separated allowed), enables `credentials: true`, and allows `Content-Type`, `Authorization`, and `X-Request-Id`. The client API layer (`client/src/lib/api.ts`) already sends `credentials: "include"` on every request.

If any one of these is wrong, login returns `200` but the browser silently drops the cookie, and every later authenticated call returns `401`. The fix is configuration, not auth code.

> **Third-party cookie caveat:** `*.vercel.app` and `*.onrender.com` are different registrable domains, so the cookie is third-party. Chrome accepts `SameSite=None; Secure`, but Safari ITP and some Firefox modes may still block third-party cookies. For production reliability, use two custom subdomains under one registrable domain (for example `app.example.com` and `api.example.com`). Cross-origin still applies, so keep `SameSite=None; Secure`; the cookie becomes same-site, which avoids third-party blocking.

### Render (backend API)

`render.yaml` at the repository root defines the web service. Create the service from the GitHub repository as a **Blueprint**; Render reads `render.yaml`. Equivalent dashboard settings:

| Setting | Value |
| :--- | :--- |
| Service type | Web Service |
| Runtime | Node |
| Root Directory | *(leave at repository root; do not set `server`)* |
| Build Command | `npm ci --include=dev && npm run build --workspace=@agromind/shared && npm run build --workspace=server` |
| Start Command | `node server/dist/src/server.js` |
| Health Check Path | `/api/health` |

`--include=dev` is deliberate: `tsc` is a dev dependency, and the build environment may set `NODE_ENV=production`. The root install is required because this is an npm-workspaces monorepo and `server` depends on the `@agromind/shared` workspace.

Render injects `PORT` automatically. `server/src/config/env.ts` reads `process.env.PORT` (default `5000` only when unset), so no port needs to be set and it works identically in development and production.

Core environment variables (full inventory in `render.yaml` and `server/.env.example`; see `docs/RUNBOOK.md`):

| Variable | Value / note |
| :--- | :--- |
| `NODE_ENV` | `production` |
| `MONGODB_URI` | Atlas connection string |
| `JWT_SECRET` | 32+ random characters; never reuse an exposed value |
| `CLIENT_URL` | Exact Vercel production origin, e.g. `https://your-app.vercel.app` — include `https://`, no trailing slash |
| `NASA_POWER_BASE_URL` | `https://power.larc.nasa.gov/api` |
| `LLM_PROVIDER` | `gemini` (implemented), `ollama` (implemented), or `mock` (tests only). `openai`/`anthropic` are not implemented |
| `LLM_API_KEY` | Provider key; leave empty to force the verified `source_fallback` path |
| `LLM_MODEL` | Provider model name, e.g. `gemini-3.8-flash` |
| `ADMIN_EMAIL` | Seed-script admin login (only needed when running `seed:admin`) |
| `ADMIN_PASSWORD` | **Never set in production** — local seed script only |

Do **not** set `PORT` manually. `CLIENT_URL` may contain multiple comma-separated origins, but each must be the exact scheme + host with no trailing slash.

### Vercel (frontend)

Import the same GitHub repository. Set **Root Directory to the repository root** (leave it blank or `./`), **not** `client`. This is required because `client/package.json` depends on the private `@agromind/shared` workspace; installing inside `client` alone would try to fetch `@agromind/shared@*` from the public registry and fail. The root install resolves the workspace before Vercel builds the client.

`vercel.json` at the repository root sets:

- Install Command: `npm ci --include=dev`
- Build Command: `npm run build --workspace=client`
- Output Directory: `client/dist`
- Framework: `vite`
- Rewrite: every path to `/index.html`, so React Router deep links survive a refresh. Existing static files (including `/assets/*`, `/sw.js`, `/manifest.webmanifest`) are served from the filesystem first.

Set exactly this environment variable on the Vercel project (Production, and Preview if you want previews to authenticate):

| Variable | Value / note |
| :--- | :--- |
| `VITE_API_BASE_URL` | Exact Render URL plus `/api`, e.g. `https://your-service.onrender.com/api` — include `https://`, no trailing slash |

`VITE_*` values are baked in at build time, so changing this variable requires a redeploy.

### Cross-wiring order (avoids the chicken-and-egg)

1. Create the Vercel project and deploy once (auth will not work yet). Note its production URL.
2. Create the Render Blueprint/service with `CLIENT_URL` set to that Vercel URL.
3. Once Render is live, set `VITE_API_BASE_URL=https://<render-host>/api` on Vercel and redeploy.
4. Run the smoke test in section 6 against the Vercel URL. Confirm `POST /api/auth/login` sets a `token` cookie with `SameSite=None; Secure` in DevTools, and `GET /api/auth/me` returns `200`.

### Static serving on Render is inactive in this topology

`server/src/app.ts` still tries to serve `client/dist` when `NODE_ENV=production`, but it first resolves the directory and only serves it if `client/dist/index.html` exists; otherwise it logs `Client build not found; production SPA serving is disabled.` Render builds only the server workspace, so `client/dist` is absent and this code path is harmless. It exists solely for Option A (same-origin).

## Prerequisites

- Node.js 20+ and npm 10+ on the build/run host.
- MongoDB Atlas cluster and a database user.
- TLS certificate for the public domain (required for `secure` cookies and service workers).
- NASA POWER network access from the API host (`https://power.larc.nasa.gov`).
- Optional: a supported LLM provider and API key. Without a working provider, advice uses the verified `source_fallback` path.
- Ability to set environment variables and restart the API process.

## 1. Build

From the repository root:

```bash
npm ci
npm run lint
npm test
npm run build
```

Artifacts:

- `client/dist/` — static SPA, service worker, manifest, PNG/SVG icons.
- `server/dist/` — compiled API.
- `shared/dist/` — compiled shared package.

Do not deploy `.env` files or `node_modules` from the build machine.

## 2. Configure the API

Set these environment variables in the hosting provider or process manager. Never commit real values.

| Variable | Required | Notes |
| :--- | :--- | :--- |
| `NODE_ENV` | Yes | Use `production`. Enables `SameSite=None; Secure` cookies and production CORS behavior. |
| `PORT` | No | Defaults to `5000`; Render assigns `PORT` automatically, so leave it unset there. |
| `MONGODB_URI` | Yes | Atlas connection string with a least-privilege database user. |
| `JWT_SECRET` | Yes | At least 32 characters; generate with a cryptographically secure random source. |
| `CLIENT_URL` | Yes | Public HTTPS origin(s), comma-separated if needed, e.g. `https://app.example.com`. For split deployment this must be the exact Vercel URL, including `https://`, no trailing slash. |
| `NASA_POWER_BASE_URL` | No | Defaults to `https://power.larc.nasa.gov/api`. |
| `LLM_PROVIDER` | No | `gemini` (implemented), `ollama` (implemented), or `mock` (tests only); `openai`/`anthropic` are not implemented. The fallback path works without it. |
| `LLM_API_KEY` | No | Required only for a live LLM provider. |
| `LLM_MODEL` | No | Provider-specific model name. |
| `ADMIN_EMAIL` | Seed only | Administrator login to create/check; not needed by the running API. |
| `ADMIN_PASSWORD` | Seed only | Strong password for the seed script; not needed by the running API. |

MongoDB Atlas checklist:

- Create a database user for the API only.
- Allow the API host's egress IP; avoid `0.0.0.0/0` in production if possible.
- Enable backups consistent with your retention policy.
- Keep the connection string and JWT secret out of logs and source control.

## 3. Seed

Run once against the production database:

```bash
npm run seed:knowledge --workspace server
npm run seed:admin --workspace server
```

`seed:knowledge` upserts 18 sources and 48 chunks (46 verified, 2 needs_verification) and prints the verified counts. `seed:admin` creates the configured administrator if it does not already exist; it does not overwrite an existing password.

## 4. Serve the SPA

In the split Vercel + Render topology, Vercel serves `client/dist` and Render serves only `/api`; skip this section. In the same-origin topology, the production API process already serves `client/dist` with SPA fallback. If you front it with Nginx or a platform router instead, use the same rules:

- Serve `client/dist` at `/`.
- Return `index.html` for unknown non-API, non-asset routes so React Router can handle `/app`, `/about-ai`, `/offline`, etc.
- Return real `404` for missing `/assets/*` files.
- Serve `/sw.js` with `Cache-Control: no-cache` so updates are picked up.
- Serve hashed assets with long-lived immutable caching.
- Set `Content-Type: application/manifest+json` for `/manifest.webmanifest` if your server does not derive it.
- Do not cache `index.html` aggressively; the service worker manages offline shell caching.

Security headers to add at the proxy:

- `Strict-Transport-Security` with a suitable max-age after HTTPS is confirmed.
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy` limiting geolocation to self if the map feature needs it.
- A Content-Security-Policy that allows the fonts, NASA POWER, map tiles, and API origins actually used. Test it before enforcing.

## 5. Proxy the API

Proxy `/api/*` to the Node process. Preserve the original host/protocol headers if your framework relies on them. Do not strip cookies.

Health check:

```bash
curl -i https://your-domain.example/api/health
```

Expected: `200`, `status: "ok"`, `database.status: "connected"`.

## 6. Production Smoke Test

After deployment:

1. Load `/` and confirm the Bangla landing page renders.
2. Load `/about-ai` and confirm the methodology, rule table, and source links render.
3. Register a real test farmer only if you will delete the account afterward; accept consent.
4. Create a farm with real coordinates and a real crop stage.
5. Refresh risk and confirm NASA POWER provenance and a timestamp.
6. Generate advice only when a moderate/high risk exists; otherwise confirm the honest `NO_ACTIVE_RISK` state.
7. Confirm source citations and confidence labels.
8. Export data and delete the test account.
9. Load `/offline`, then go offline and reload; confirm the cached offline shell appears.
10. Check the browser console for mixed-content, cookie, CORS, or service-worker errors.

Do not use fabricated farm, yield, money, or water figures in a production smoke test.

## 7. PWA Notes

- Service worker cache: `agromind-shell-v4`.
- Shell includes `/`, `/index.html`, `/offline`, the manifest, and app icons.
- Navigation is network-first with cached-shell fallback. API responses are **not** cached.
- Authenticated data therefore requires network access; offline shows the app shell/offline page, not stale farmer data. This is intentional to avoid caching personal data.
- After changing the service worker or shell list, bump the cache name and verify activation in a clean browser profile.

## 8. Operations

- Run the API under a process manager (systemd, container restart policy, or platform process supervisor) with graceful shutdown.
- Send logs to a durable sink. Request logs contain method, URL, status, response time, and request ID; they do not contain cookies or authorization headers.
- Monitor `/api/health`, error rates, NASA POWER failures, and MongoDB connection state.
- Back up MongoDB and test a restore before the final demonstration.
- Rotate `JWT_SECRET` only with a planned session invalidation; all existing cookies become invalid.
- Keep `.env` files out of git. `.gitignore` covers `.env` and `.env.*` while allowing `.env.example`.

## 9. Rollback

1. Keep the previous `client/dist` and server release artifact.
2. Re-point the static root and API process to the previous release.
3. If a service-worker change caused stale clients, bump the cache version and deploy; do not rely on users clearing storage.
4. Database migrations are seed/upsert based; do not delete knowledge sources or chunks without a backup.

## 10. What Was Not Done

- No cloud account, domain, TLS certificate, or deployment credential was available.
- No git remote was configured, so the local repository could not be pushed to a hosting provider.
- No public URL was created or verified.
- No CI/CD pipeline was configured.
- No production MongoDB was provisioned for this task; local verification used the configured Atlas cluster.
- `render.yaml` and `vercel.json` were authored for the split topology, but no Render or Vercel project was created, and no Git remote was added.

Use this guide with the hosting platform of your choice (VPS with Nginx, a container platform, or a PaaS that supports a long-running Node process and static files). Do not claim a deployment until the smoke test above passes against a real public URL.
