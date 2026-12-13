# AgroMind MCP Server

A [Model Context Protocol](https://modelcontextprotocol.io) server, built with
the official `@modelcontextprotocol/sdk`, that exposes AgroMind Climate
Coach's Bangladesh agriculture data as **read-only tools** for MCP clients and
agents (Claude Desktop, Cursor, and any other MCP host).

It wraps the **existing** AgroMind services/data — the same figures the
website and REST API serve, with the same source labels and honesty limits.
No new data is created, nothing is fabricated, and **no new environment
variables** are required.

## Tools

| Tool | What it returns | Provenance / limits |
| --- | --- | --- |
| `crop_recommendations` | Recommended crops for a district + season (`kharif1` Mar–Jun, `kharif2` Jul–Oct, `rabi` Nov–Feb; defaults to current season), with typical transplant/harvest months | District+season lookup built from the public **SPAS-Dataset-BD** dataset (64 districts). Live weather is deliberately not fed into the trained model (it memorises exact dataset profiles). Honest limit: within a season the list is the same or nearly the same for all districts. |
| `market_prices` | Crop market prices — all crops, or one crop key (e.g. `rice`, `potato`) with stamped price entries, dated price history and the flagged `isEstimate` 2–3 month band | **Dated snapshot, NOT live prices.** Bangladesh publishes no official live price API; these are verified DAM/TCB government-board prices, each stamped with price date, unit, market and level (retail/wholesale). Crops with no published board price return `latestPrice: null`. |
| `weather_forecast` | 7-day forecast for a district centroid: precipitation mm, precipitation probability %, max/min °C, max wind km/h | **Open-Meteo** model forecast (free, no API key), Asia/Dhaka dates. Separate from AgroMind's NASA POWER observed-data pipeline. Values verbatim; nulls stay null; upstream failure errors honestly. |
| `pest_risks` | Major pests/diseases of a crop, attack stage windows (English + Bangla), weather risks | Compiled crop-protection **awareness** reference following DAE / BRRI / BARI field guidance. **No pesticide names or doses** — control decisions belong with the local agriculture officer. |
| `yield_estimate` | Expected yield (kg) for a crop × acres, with ±20% band; indicative income only where a dated board price exists for the same produce form | **BBS** Yearbook of Agricultural Statistics-2025, Table 2.1.1 average yields (2024-25, kg/acre). An estimate from a national average, not a field forecast. Unverified crops (e.g. paddy) return `available: false`. |
| `marketplace_listings` | Admin-approved marketplace listings (dealers, crops for sale, equipment rental), optional type/district filter | **User-entered** listings and prices — not verified, not government-board prices; nothing is seeded, so an empty list is honest. Phone numbers and owner identities are stripped; contacting an owner happens inside AgroMind after login, with no payment flow. Needs the database (HTTP transport); over stdio it returns `available: false` honestly. |

All tools carry `readOnlyHint: true` annotations, and every result payload
repeats its `source` and limits so agents can pass the labels on to users.

## Transport 1 — Streamable HTTP (`/mcp`)

Mounted on the existing Express app at **`POST /mcp`** in **stateless** mode
(no sessions; `GET`/`DELETE` answer 405). Rate-limited per IP
(120 requests / 15 min). No authentication: every tool is read-only and
serves the same public data as the unauthenticated `/api/market`,
`/api/pests`, `/api/yield` and `/api/weather/forecast` endpoints. The one
user-created dataset, `marketplace_listings`, exposes only admin-approved
listings with phone numbers and owner identities stripped. If a future
tool ever exposes private user/farm data, it must not be added here
without auth.

Production URL (once deployed): `https://agromind-api-ngj2.onrender.com/mcp`
Local: `http://localhost:5000/mcp` (with the server running).

Cursor / generic remote-MCP config:

```json
{
  "mcpServers": {
    "agromind": {
      "url": "https://agromind-api-ngj2.onrender.com/mcp"
    }
  }
}
```

Smoke test with curl (JSON-RPC):

```bash
curl -s -X POST http://localhost:5000/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"curl","version":"1.0.0"}}}'

curl -s -X POST http://localhost:5000/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}'

curl -s -X POST http://localhost:5000/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"market_prices","arguments":{"crop":"rice"}}}'
```

## Transport 2 — stdio (local MCP hosts)

Entry point: `server/src/mcp/stdio.ts`. Needs **no environment variables and
no database** — the tools wrap the in-repo datasets/services directly
(`weather_forecast` calls the free Open-Meteo API).

Run it directly:

```bash
npm run mcp:stdio --workspace=server   # from the repo root (tsx, no build)
# or, after `npm run build --workspace=server`:
node server/dist/src/mcp/stdio.js
```

### Claude Desktop

Add to `claude_desktop_config.json` (adjust the absolute path to your clone):

```json
{
  "mcpServers": {
    "agromind": {
      "command": "node",
      "args": ["/absolute/path/to/agromind-climate-coach/server/dist/src/mcp/stdio.js"]
    }
  }
}
```

(Requires a prior `npm install && npm run build --workspace=server`.)

### Cursor

Add to `.cursor/mcp.json` in the project (or Cursor Settings → MCP):

```json
{
  "mcpServers": {
    "agromind": {
      "command": "npm",
      "args": ["run", "mcp:stdio", "--workspace=server"],
      "cwd": "/absolute/path/to/agromind-climate-coach"
    }
  }
}
```

## Reuse

This is a **standalone agriculture-data MCP server**: the tool layer
(`src/mcp/tools.ts`) depends only on AgroMind's dataset/service modules, and
the server factory (`src/mcp/server.ts`) is transport-agnostic. Other agents
and projects can reuse it as-is over Streamable HTTP (the production `/mcp`
URL above) or stdio (clone the repo and point any MCP host at
`stdio.ts`/`stdio.js`) to answer Bangladesh farming questions — crop choice
by district/season, dated government-board market prices, district weather
forecasts, pest awareness and BBS yield estimates — without scraping the
website or re-implementing the data pipelines. The honesty labels (dated
snapshot, estimate bands, awareness-only pest data) travel with every result,
so downstream agents inherit them instead of having to rediscover the limits.

## Files

- `tools.ts` — the six tool handlers + registration (descriptions carry provenance/limits)
- `server.ts` — `createAgroMindMcpServer()` factory (official SDK `McpServer`)
- `http.ts` — Streamable HTTP transport (stateless, rate-limited), mounted at `/mcp` in `src/app.ts`
- `stdio.ts` — stdio entry point (`npm run mcp:stdio --workspace=server`)
- Tests: `server/tests/mcp.test.ts`
