# MCP used + embeddings endpoint + webhooks + SSE (Round 3, track C)

AgroMind already **serves** MCP (our own server at `POST /mcp` plus a
stdio entry, `server/src/mcp/`). This track adds the consuming side and
three additive platform surfaces. Everything is env-gated with safe
defaults: **zero new environment variables = previous behaviour**.

## 1. External MCP consumption ("MCP used")

- **External server:** the official
  [`@modelcontextprotocol/server-filesystem`](https://www.npmjs.com/package/@modelcontextprotocol/server-filesystem)
  (a real third-party MCP server, installed as a server dependency —
  not code we wrote).
- **Transport:** stdio. Our client (`server/src/agents/externalMcp.ts`,
  built on `@modelcontextprotocol/sdk` `Client` +
  `StdioClientTransport`) spawns the installed package's bin entry with
  the current Node — no `npx`, no network fetch at runtime.
- **Consumer:** the Mastra market-analyst agent
  (`POST /api/agents/market-analyst`). When enabled and the external
  server genuinely answers, two extra Mastra tools are attached —
  `external-docs-list` and `external-docs-read` — which call the
  external server so the agent can consult AgroMind's own project
  documentation. The response `data.externalMcp` reports exactly
  whether that happened.
- **Tools consumed (read-only allowlist):** `list_allowed_directories`,
  `list_directory`, `directory_tree`, `get_file_info`,
  `read_text_file`/`read_file`, `search_files`. The filesystem server's
  write/edit/move/create tools are filtered out in our client even
  though the server offers them; they are never exposed to the agent.
- **Security scoping:**
  - Env-gated: nothing spawns unless `EXTERNAL_MCP_ENABLED` is truthy.
  - Lazy spawn on first use, never at server boot; connect/call
    timeout (`EXTERNAL_MCP_TIMEOUT_MS`, default 30s, clamped 1–60s).
  - The server is launched with exactly one allowed directory:
    `EXTERNAL_MCP_DOCS_DIR`, defaulting to the repo `docs/` folder.
  - Every `path` argument is additionally checked in our client to
    resolve (lexically and, when it exists, after symlink resolution)
    inside that directory before the call is made.
  - Graceful absence: any spawn/connect failure returns an honest
    `available: false` status and the agent runs with its original
    tools only. Nothing is faked. (The installed server package
    declares Node `>=24`; on an older host runtime the spawn fails and
    this honest unavailable state is what you get — check the status
    endpoint after enabling.)
- **Operator surfaces:**
  - `GET /api/agents/external-mcp/status` (authenticated) — honest
    `enabled` / `available` / tool list / error.
  - `POST /api/agents/external-mcp/read-doc` `{ relativePath }`
    (officer/admin) — read one doc through the external server;
    503 when not enabled.
  - Smoke test: `npm run mcp:external-smoke --workspace=server`
    (enables the path for that process only, lists tools + docs, reads
    `AGENT_FRAMEWORKS.md`, prints a JSON summary, non-zero exit on
    failure).

### Extra external servers: fetch + sequential-thinking

`server/src/agents/externalMcpExtra.ts` additionally consumes two
official MCP reference servers, genuinely wired to operator routes
(not just a status stub):

- **fetch** — `mcp-server-fetch` spawned via `uvx mcp-server-fetch`;
  allowlisted tool: `fetch` only. URLs are restricted in our client to
  public `https://` addresses (literal IPs, localhost, `.local` /
  `.internal` hosts are rejected) to bound SSRF risk.
- **sequential-thinking** —
  `@modelcontextprotocol/server-sequential-thinking` spawned via
  `npx -y …`; allowlisted tool: `sequentialthinking` only.

Env-gated by `EXTERNAL_MCP_EXTRA_ENABLED` (off by default; nothing
spawns, routes return 503). Because `uvx`/`npx -y` may download the
server package on first use, this is officer/admin-only and should
only be enabled where that download is acceptable. Timeout:
`EXTERNAL_MCP_EXTRA_TIMEOUT_MS` (default 30s, clamped 1–60s).

- `GET /api/agents/external-mcp/extra/status` (authenticated) — honest
  per-server `enabled` / `available` / allowlisted tools / error;
  when enabled it really spawns each server and lists its tools.
- `POST /api/agents/external-mcp/extra/fetch` `{ url, maxLength? }`
  (officer/admin) — fetch one public HTTPS page through the fetch MCP
  server.
- `POST /api/agents/external-mcp/extra/think`
  `{ thought, thoughtNumber?, totalThoughts?, nextThoughtNeeded? }`
  (officer/admin) — one sequential-thinking step through that server.

## 2. Embeddings / model-serving endpoint

- `POST /api/embeddings` (authenticated, rate-limited 30/15min,
  zod-validated): `{ text }` or `{ texts: [...] }` (batch cap 16,
  2,000 chars per text), optional `taskType`
  (`RETRIEVAL_QUERY` default / `RETRIEVAL_DOCUMENT`). Returns
  `{ model, dimensions: 768, count, embeddings: [{ index, values }] }`
  from the existing Gemini embeddings service
  (`server/src/services/embeddings.ts`, `gemini-embedding-001`).
- `GET /api/embeddings/status` — honest `configured` / model /
  dimensions / caps.
- No embedding key configured → **503 `EMBEDDINGS_NOT_CONFIGURED`**.
  Upstream failure → **502**. There is deliberately no hash/fake-vector
  fallback.

## 3. Outbound webhooks

- Registration (approved officer / admin only):
  `POST /api/webhooks` `{ url, events, district?, description?, secret? }`,
  `GET /api/webhooks`, `DELETE /api/webhooks/:id`,
  `POST /api/webhooks/:id/test`, `GET /api/webhooks/:id/deliveries`.
  The signing secret is generated if not supplied, returned **once** in
  the create response, and stored `select: false` so it can never be
  read back through the API.
- Events: `officer_advice.created` (new officer-advice community post),
  `risk.alert` (moderate/high risk snapshot on farm risk refresh),
  `webhook.test` (explicit owner test). Optional per-webhook district
  scope filters delivery.
- **Dispatch is env-gated:** with `WEBHOOKS_ENABLED` unset (default)
  nothing is sent; registrations and the explicit owner test delivery
  still work (the test is a direct user action and is logged).
- **Signing:** headers `X-AgroMind-Event`, `X-AgroMind-Delivery`
  (uuid, stable across the retry), `X-AgroMind-Timestamp` (unix
  seconds) and `X-AgroMind-Signature: sha256=<HMAC-SHA256(secret,
  "<timestamp>.<body>")>`. Receivers should verify the signature and
  reject stale timestamps.
- **Delivery policy:** 5s timeout per attempt, exactly one retry on
  network error or non-2xx. Every outcome is written to the delivery
  log (`WebhookDelivery`) and the webhook's `lastDeliveryAt` /
  `lastStatus` are updated. Dispatch never throws into a request
  handler.
- **SSRF guard:** HTTPS only, except plain HTTP to loopback (local test
  receivers); literal private/link-local IPs and `.local`/`.internal`
  hosts are rejected. This cannot fully prevent DNS-rebinding to a
  private address; registration is officer/admin-only and payloads
  contain no secrets, which bounds the risk.

## 4. SSE live notifications (streaming)

- `GET /api/events/stream` (authenticated; httpOnly cookie via
  `EventSource` `withCredentials`, or Bearer for non-browser clients).
  Sends a `ready` event on connect, then `community.post.created`,
  `officer_advice.created` and `risk.alert` events, with a
  `: heartbeat` comment every 25s.
- Routing (`server/src/services/eventBus.ts`): per-user events
  (`risk.alert` → farm owner only), per-district events (officer
  advice / region posts → that district + admins), otherwise all
  authenticated subscribers.
- Client hook: `client/src/lib/useEventStream.ts` — feature-detected
  (no `EventSource` = app behaves as before), reconnect with
  exponential backoff (1s → 30s cap), cleanup on unmount.
- Honest scope: in-process pub/sub, correct for the current
  single-instance deployment; no persistence — SSE is a "something
  changed, re-fetch over REST" signal, never the source of truth.
  Multi-instance scaling would need a shared broker (e.g. Redis
  pub/sub).

## Environment variables (all optional)

| Variable | Default | Purpose |
|---|---|---|
| `EXTERNAL_MCP_ENABLED` | _(off)_ | Consume the external filesystem MCP server |
| `EXTERNAL_MCP_DOCS_DIR` | repo `docs/` | The one directory the external server may read |
| `EXTERNAL_MCP_TIMEOUT_MS` | `30000` | Connect/call timeout (clamped 1–60s) |
| `EXTERNAL_MCP_SERVER_ENTRY` | _(installed bin)_ | Override the server entry file |
| `EXTERNAL_MCP_EXTRA_ENABLED` | _(off)_ | Consume fetch + sequential-thinking MCP servers |
| `EXTERNAL_MCP_EXTRA_TIMEOUT_MS` | `30000` | Extra-server connect/call timeout (clamped 1–60s) |
| `WEBHOOKS_ENABLED` | _(off)_ | Enable outbound webhook dispatch |

## Tests

`server/tests/r3c-externalMcp.test.ts`, `r3c-embeddings.test.ts`,
`r3c-webhooks.test.ts`, `r3c-events.test.ts` — allowlist/path-scoping
with a fake MCP client, embeddings 401/503/502/success/validation,
webhook signing/retry-once/dispatch gating/SSRF guard/CRUD roles with
mocked fetch, SSE handler routing/heartbeat/cleanup + 401 unauthenticated.
