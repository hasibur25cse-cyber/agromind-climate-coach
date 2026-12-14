# Tunneling for AgroMind development — Cloudflare Tunnel & ngrok

> **Scope: development only.** Production AgroMind runs on Vercel (client) +
> Render (API) — see `docs/DEPLOYMENT.md`. A tunnel is a temporary, outbound-only
> bridge from a developer machine to a public HTTPS URL so that a phone, a
> webhook sender, or an MCP client can reach a service that only exists on
> `localhost`. Nothing in production depends on a tunnel, and no tunnel should
> ever front the production database, an admin session, or real farmer data.

Local ports in this repo (verified in code):

| Service | Port | Source |
|---|---|---|
| Express API | `5000` (`PORT`, default) | `server/src/config/env.ts` |
| Vite client (dev) | `5173`, proxies `/api` → `localhost:5000` | `client/vite.config.ts` |
| MCP server (Streamable HTTP, `/mcp`) | `5000` (same API server) | `server/src/mcp/` mounted in `server/src/app.ts` |
| Ollama (local-LLM provider) | `11434` | `LLM_PROVIDER=ollama`, `OLLAMA_BASE_URL` in `server/src/config/env.ts`; see `docs/local-llm.md` |

Honesty note: the `/mcp` endpoint and the Ollama provider **now exist in
this tree** (integrated 2026-12-12: MCP Streamable HTTP + stdio in
`server/src/mcp/`, `LLM_PROVIDER=ollama` in `server/src/services/llm.ts`).
What is still **not demonstrated** is a live tunnel run — tunnel creation
is blocked from the sandbox VM (evidence log at the end), so sections 3–4
describe real endpoints with prepared, not-yet-run tunnel commands.

---

## 1. Cloudflare Tunnel (`cloudflared`)

### Install

```bash
# Linux x86_64, user-space (no sudo) — the exact method used for the evidence run
mkdir -p ~/workspace/tools
curl -fsSL -o ~/workspace/tools/cloudflared \
  https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64
chmod +x ~/workspace/tools/cloudflared
~/workspace/tools/cloudflared --version

# macOS:  brew install cloudflared
# Windows: winget install --id Cloudflare.cloudflared
```

### Quick tunnel (no account, ephemeral URL)

Best for a one-off demo or phone test. The URL is random
(`https://<words>.trycloudflare.com`), changes every run, has **no uptime
guarantee and no built-in authentication** — anyone who has the URL can reach
the service. Treat it like a public deployment for as long as it runs.

```bash
# 1) start the AgroMind API (terminal A)
npm run dev --workspace=server          # listens on :5000

# 2) expose it (terminal B)
cloudflared tunnel --no-autoupdate --url http://127.0.0.1:5000
# → prints https://<random>.trycloudflare.com ; Ctrl+C kills the tunnel

# 3) verify from anywhere
curl https://<random>.trycloudflare.com/api/health
```

To test the full app on a real phone (PWA install, service worker, Web Push —
all of which require a secure context that `http://192.168.x.x` is not),
tunnel the Vite client instead; its `/api` proxy still reaches the local API:

```bash
npm run dev                              # server :5000 + client :5173
cloudflared tunnel --no-autoupdate --url http://127.0.0.1:5173
```

CORS: the API only allows origins listed in `CLIENT_URL` (plus
`localhost:5173` in development — `server/src/app.ts`). If the browser calls
the API cross-origin from a tunnel URL, add that exact origin first, e.g.
`CLIENT_URL=http://localhost:5173,https://<random>.trycloudflare.com` in
`server/.env`, then restart the API. Never use `*` — credentials are enabled.

### Named tunnel (stable hostname, your own domain, Access control)

Use when the URL must stay stable across sessions (e.g. a webhook sender
configured once) or must sit behind authentication. Requires a free
Cloudflare account and a domain on Cloudflare DNS.

```bash
cloudflared tunnel login                              # browser auth, writes ~/.cloudflared/cert.pem
cloudflared tunnel create agromind-dev                # writes ~/.cloudflared/<tunnel-id>.json (secret!)
cloudflared tunnel route dns agromind-dev dev.example.com
```

`~/.cloudflared/config.yml`:

```yaml
tunnel: <tunnel-id>
credentials-file: /home/<you>/.cloudflared/<tunnel-id>.json
ingress:
  - hostname: dev.example.com
    service: http://127.0.0.1:5000
  - service: http_status:404
```

```bash
cloudflared tunnel run agromind-dev
curl https://dev.example.com/api/health
```

**Authentication / allowlist:** put the hostname behind Cloudflare Access
(Zero Trust dashboard → Access → Applications → add `dev.example.com`,
policy = allow only your email / one-time PIN). Access is enforced at
Cloudflare's edge before traffic reaches the tunnel, so the local service
needs no changes. Quick tunnels cannot use Access — that alone is a reason
to prefer a named tunnel for anything beyond a throwaway demo. Keep
`~/.cloudflared/*.json` and `cert.pem` out of git; they are credentials.

## 2. ngrok

ngrok needs a free account and an authtoken even for basic HTTP tunnels;
there is no anonymous mode. That is the main practical difference from a
Cloudflare quick tunnel.

```bash
# install: https://ngrok.com/download  (or: brew install ngrok / winget install ngrok.ngrok)
ngrok config add-authtoken <your-token>   # from https://dashboard.ngrok.com/get-started/your-authtoken

# expose the API, password-protected
ngrok http 5000 --basic-auth "agromind:<choose-a-password>"
# → https://<random>.ngrok-free.app ; inspector UI at http://127.0.0.1:4040
```

Useful flags:

```bash
ngrok http 5173                                   # full app on a phone (Vite proxies /api)
ngrok http 5000 --basic-auth "user:pass"          # HTTP basic auth at the edge
ngrok http 5000 --oauth google                    # require Google sign-in (paid plans / policy dependent)
ngrok http 5000 --cidr-allow 203.0.113.0/24       # IP allowlist (example range — use your real one)
ngrok http 5000 --url https://agromind-dev.ngrok.app   # reserved domain (paid / claimed static domain)
```

Notes:

- The free tier shows an interstitial warning page for browser visits;
  API/webhook clients sending a non-browser `User-Agent` (or the
  `ngrok-skip-browser-warning: true` header) bypass it.
- The request inspector at `http://127.0.0.1:4040` replays captured
  requests — excellent for webhook debugging, and a reason to never tunnel
  real credentials or farmer data: payloads sit in the inspector.
- Same CORS rule as above: add the ngrok origin to `CLIENT_URL` if the
  browser calls the API cross-origin.

## 3. Exposing the local MCP server (`/mcp` in this tree; tunnel run pending)

AgroMind's MCP server (`server/src/mcp/`) serves **Streamable HTTP** at
`/mcp` on the API server itself (port `5000`), plus a stdio transport
(`npm run mcp:stdio --workspace=server`) for local MCP clients. A stdio
server cannot be tunneled directly (it is a pipe, not a socket); tunnel
the HTTP shape instead:

```bash
# 1) run the API server (serves POST /mcp alongside /api)
npm run dev --workspace=server

# 2) tunnel it — with authentication, because MCP tools can act
cloudflared tunnel --no-autoupdate --url http://127.0.0.1:5000
# or
ngrok http 5000 --basic-auth "mcp:<choose-a-password>"

# 3) point the MCP client at https://<tunnel-host>/mcp
```

Note this exposes the whole API, not just `/mcp` — for a demo, prefer a
throwaway local database and no real farmer data (see scope note above).
The tools themselves are read-only public agriculture data.

Security requirements for a tunneled MCP endpoint:

- **Authenticate every request** (bearer token checked by the MCP server,
  and/or edge auth: ngrok basic-auth / Cloudflare Access). A quick-tunnel
  URL alone is not authentication.
- Validate the `Origin` header and bind to `127.0.0.1` (DNS-rebinding
  protection, per the MCP Streamable HTTP spec); the tunnel is the only
  intended ingress.
- Scope tools read-only for demos; a tunneled write tool is a public write
  tool if the URL leaks.

## 4. Exposing a local Ollama-backed server (provider in this tree; tunnel run pending)

Two different shapes; prefer the first:

**(a) Tunnel the AgroMind API, keep Ollama private (preferred).** Ollama
stays on `127.0.0.1:11434`, the API calls it locally, and only the API
(with its JWT auth, rate limiter and CORS allowlist) is exposed:

```bash
ollama serve                                   # 127.0.0.1:11434 by default
LLM_PROVIDER=ollama npm run dev --workspace=server   # API on :5000, LLM calls stay local
cloudflared tunnel --no-autoupdate --url http://127.0.0.1:5000
```

**(b) Tunnel Ollama itself (only for a trusted, short-lived test).** Ollama
has **no built-in authentication** — anyone who can reach the port can run
inference and list/pull models. Never expose it on a bare quick tunnel:

```bash
# edge auth is mandatory here
ngrok http 11434 --basic-auth "ollama:<choose-a-password>"
# or a named Cloudflare tunnel + Access policy (section 1)
curl -u ollama:<password> https://<tunnel-host>/api/tags
```

Keep `OLLAMA_HOST=127.0.0.1:11434` (do not bind `0.0.0.0` on a shared
network) and set `OLLAMA_ORIGINS` narrowly if a browser must call it.

## 5. Webhook receiver testing & Web Push

AgroMind today has no inbound webhook endpoint; Web Push is **outbound**
(`server/src/services/push.ts`, `web-push` + VAPID keys, routes under
`/api/push`). Tunnels help in two concrete ways:

1. **Real-device push/PWA test.** Service workers and push subscriptions
   require HTTPS (or `localhost`). Tunnel the client (section 1/2), open
   the tunnel URL on the phone, log in, enable notifications in Settings.
   The subscription is stored against that tunnel origin — when the tunnel
   dies, that subscription is useless; delete test subscriptions after.
   VAPID keys must be set on the local server (`VAPID_PUBLIC_KEY`,
   `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` in `server/.env`; generate with
   `npx web-push generate-vapid-keys`). Until they are set, push stays
   honestly disabled (`configured: false`).
2. **Receiving third-party webhooks during development** (e.g. testing a
   future payment/SMS callback). Point the sender at
   `https://<tunnel-host>/api/<callback-path>`, watch requests arrive in
   the ngrok inspector (`http://127.0.0.1:4040`) or the API's request log,
   and verify the sender's signature header in code before trusting the
   payload — a tunnel URL is public, so unsigned callbacks must be treated
   as untrusted input. Use a named tunnel / reserved ngrok domain if the
   sender's dashboard needs a stable URL.

## 6. Lifecycle & security posture

| | Development tunnel | Production |
|---|---|---|
| Where | Developer machine, loopback service | Vercel (client) + Render (API) |
| URL | Ephemeral (quick/free) or dev subdomain (named/reserved) | Stable public domains |
| Lifetime | Minutes–hours; Ctrl+C ends it | Always on, monitored |
| Data | Seed/test data only | Real farmer data |
| Auth | Edge auth (Access / basic-auth) + app JWT | App JWT, CORS allowlist, rate limits |

Rules:

- **Dev-only.** Never tunnel a service connected to the production
  MongoDB, and never log in as admin through a tunnel you don't control.
- **Assume the URL is public.** Random subdomains are obscurity, not
  security. Add edge auth for anything beyond a static demo page.
- **Secrets stay local.** Tunnel credentials (`~/.cloudflared/*.json`,
  ngrok authtoken), `server/.env`, and VAPID private keys never enter git
  or a shared doc.
- **Kill it when done.** Verify nothing is left listening/exposed
  (`pgrep -ax 'cloudflared|ngrok'`), and remove test push
  subscriptions / webhook registrations that pointed at the dead URL.
- **CORS stays an allowlist.** Add the exact tunnel origin to
  `CLIENT_URL` temporarily; remove it afterwards. No `*` with credentials.

## 7. Demo script

`scripts/tunnel-demo.sh` wraps the safe path: a throwaway local HTTP
server (clearly labelled demo content, not AgroMind data) plus a tunnel:

```bash
scripts/tunnel-demo.sh serve              # demo server on 127.0.0.1:18080
scripts/tunnel-demo.sh cloudflare 18080   # quick tunnel to that port
scripts/tunnel-demo.sh ngrok 5000         # ngrok with basic-auth prompt
scripts/tunnel-demo.sh check              # show any running tunnel processes
```

## 8. Evidence log (what actually ran)

Attempted 2026-12-12 (UTC) from the agent sandbox VM, against a throwaway
local HTTP server (`python3 -m http.server 18080 --bind 127.0.0.1`, demo
JSON marker — **not** the AgroMind API, which needs MongoDB/JWT env):

- ✅ `cloudflared` downloaded user-space to `~/workspace/tools` and ran:
  `cloudflared version 2026.12.0 (built 2026-12-03)`.
- ✅ Local demo server verified: `GET http://127.0.0.1:18080/index.json`
  → `200` with the demo marker.
- ❌ **Quick tunnel could not be established from this VM.** Both the
  default (QUIC) and `--protocol http2` attempts failed at tunnel
  creation: `failed to request quick Tunnel: Post
  "https://api.trycloudflare.com/tunnel": tls: first record does not look
  like a TLS handshake`. Root cause: this sandbox has no direct egress —
  outbound traffic must go through an HTTP proxy, direct TLS is
  intercepted/blocked, and `cloudflared` does not use the proxy
  environment for the quick-tunnel API call. This is a sandbox network
  limitation, not a `cloudflared` or AgroMind defect; the same commands
  are expected to work on a normal developer machine. No public URL was
  created, so there was nothing to `curl` and nothing left exposed
  (verified: no `cloudflared`/demo-server processes remained).
- ❌ **ngrok not run.** The binary download
  (`bin.equinox.io/.../ngrok-v3-stable-linux-amd64.tgz`) returned `403`
  through the sandbox egress proxy, and ngrok additionally requires an
  account authtoken, which was not available/provided. The ngrok commands
  above are prepared from ngrok's documented CLI, not from a live run.

So: **prepared and verified locally** (install, local target, exact
commands, auth/lifecycle guidance); **not yet demonstrated end-to-end**
(public URL serving traffic) because the sandbox network blocks tunnel
creation. First run on a developer machine should follow section 1 and
record the `curl …/api/health` result here.


## localtunnel

`scripts/tunnel-demo.sh localtunnel [port]` runs localtunnel via npx (no account) to expose a local dev server for webhook/MCP demo testing. Dev-only, public URL, test data only.


## Tailscale Funnel

`scripts/tunnel-demo.sh tailscale [port]` runs `tailscale funnel` (needs Tailscale account/login on the developer machine). Dev-only.

## Pinggy

`scripts/tunnel-demo.sh pinggy [port]` runs an SSH reverse tunnel via a.pinggy.io (no account for basic use). Dev-only, public URL, test data only.

## ngrok

`scripts/tunnel-demo.sh ngrok [port]` runs ngrok with basic-auth (needs the developer's own authtoken). Dev-only.
