# Deployment Guide — AgroMind Climate Coach

## Status

**Not deployed.** As of 2026-10-24 there is no public URL, hosting account, or deployment credential in this environment. No `vercel`, `netlify`, `railway`, `flyctl`, `render`, or `gh` CLI was available. A local git repository now exists with one initial commit, but it has **no remote**, so it cannot be pushed to a hosting provider from here. This document describes the verified manual deployment path; it does not claim that a deployment has happened.

Production static serving is implemented in `server/src/app.ts`: when `NODE_ENV=production`, the API process serves `client/dist`, sets no-cache headers for `index.html`/`sw.js`/`manifest.webmanifest`, sets immutable caching for hashed assets, and falls back to `index.html` for non-API routes. `server/tests/spaFallback.test.ts` covers this behaviour, so a single Node process can host both the SPA and the API.

The application was verified locally in production mode:

- `NODE_ENV=production PORT=5055 node server/dist/src/server.js`
- `GET /api/health` returned `200` with `database.status = "connected"`.
- A request carrying `Authorization` and `Cookie` headers produced a request log without either header value.
- The client production build was served by `vite preview` and passed PWA installability and offline-shell checks.

## Architecture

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
| `NODE_ENV` | Yes | Use `production`. Enables secure cookies and production CORS behavior. |
| `PORT` | No | Defaults to `5000`; match the reverse-proxy upstream. |
| `MONGODB_URI` | Yes | Atlas connection string with a least-privilege database user. |
| `JWT_SECRET` | Yes | At least 32 characters; generate with a cryptographically secure random source. |
| `CLIENT_URL` | Yes | Public HTTPS origin(s), comma-separated if needed, e.g. `https://app.example.com`. |
| `NASA_POWER_BASE_URL` | No | Defaults to `https://power.larc.nasa.gov/api`. |
| `LLM_PROVIDER` | No | `gemini`, `openai`, `anthropic`, or `mock`; the fallback path works without it. |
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

`seed:knowledge` upserts 17 sources and 41 chunks (39 verified, 2 needs_verification) and prints the verified counts. `seed:admin` creates the configured administrator if it does not already exist; it does not overwrite an existing password.

## 4. Serve the SPA

The production API process already serves `client/dist` with SPA fallback. If you front it with Nginx or a platform router instead, use the same rules:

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

Use this guide with the hosting platform of your choice (VPS with Nginx, a container platform, or a PaaS that supports a long-running Node process and static files). Do not claim a deployment until the smoke test above passes against a real public URL.
