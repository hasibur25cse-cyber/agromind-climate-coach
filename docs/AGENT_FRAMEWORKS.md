# Agent frameworks in AgroMind (Track 3, 2026-12-12)

Three agent frameworks, each genuinely wired to the same verified
in-process data/services as the REST API. The site works with **zero new
environment variables**; every agent degrades to an honest, flagged
structured fallback when no LLM key is configured.

## 1. LangGraph — advisor Q&A pipeline

- Package: `@langchain/langgraph` (+ `@langchain/core`)
- Code: `server/src/services/advisorGraph.ts`
- The advisor flow as a `StateGraph`:
  `intent → retrieval → safety_gate → farm_route → corrective_retry →
  generate → grounding_check → (regenerate → grounding_check) → finalize`,
  with `fallback` for no-draft/no-source outcomes.
- Every node calls the same step functions as the legacy sequential
  pipeline (`askAdvisorLegacy` in `server/src/services/advisorQa.ts`), in
  the same order — including retrieval before the chemical-dose safety
  gate, corrective-RAG retry on weak retrieval, and the grounding
  self-check (strict regeneration once, then sentence stripping).
- Flag: `ADVISOR_ENGINE=langgraph|legacy` (default `langgraph`; the
  existing advisor test suite passes unchanged against the graph, and
  `server/tests/advisorGraph.test.ts` asserts graph routing + exact
  legacy parity). `legacy` is a one-env-var rollback and never loads
  LangGraph (dynamic import).

## 2. Mastra — market-analyst agent

- Packages: `@mastra/core`, `@ai-sdk/google`
- Code: `server/src/agents/marketAnalyst.ts`, tools in
  `server/src/agents/agentData.ts`
- Endpoint: `POST /api/agents/market-analyst` (auth + advisor rate limit)
- A Mastra `Agent` with tools over the dated DAM/TCB market snapshot,
  BBS yield table and Open-Meteo district forecast. Model: Gemini via
  `@ai-sdk/google`, keyed by `GEMINI_API_KEY` or the existing
  `LLM_API_KEY`, model from `LLM_MODEL`.
- No key / LLM failure → `mode: 'fallback_no_llm' | 'fallback_llm_error'`
  with a deterministic answer built from the same tool data. Prices are
  always labelled latest government-board snapshot, never live; the
  2–3 month band is always labelled an estimate.
- Tests (`server/tests/marketAnalyst.test.ts`): real tool execution over
  real data, no-key fallback, and a mocked-LLM run through the genuine
  Mastra agent loop (stub LanguageModel emits a tool call; Mastra
  executes the tool, then the final answer).

## 3. Google ADK — advisor agent (TypeScript)

- Package: `@google/adk`
- Code: `server/src/agents/adkAdvisor.ts`
- Endpoint: `POST /api/agents/adk-advisor` (auth + advisor rate limit)
- Demo: `npm run demo:adk --workspace=server -- "What is the rice price?"`
- A real ADK `LlmAgent` + `InMemoryRunner` with `FunctionTool`s over the
  same market/yield/weather data. `@google/adk` is dynamically imported
  only when invoked, so server boot never pays its import cost.
- Key: `GEMINI_API_KEY` (ADK's own variable), falling back to the
  existing `LLM_API_KEY`. Without a key the endpoint/demo returns the
  flagged `fallback_no_llm` structured answer — ADK itself fails
  honestly with "API key must be provided…", which we surface as the
  fallback reason rather than fabricating an answer.
- Tests (`server/tests/adkAdvisor.test.ts`): agent/tool construction,
  tool execution over real data, no-key fallback. No live Gemini call is
  made in tests.

## Environment variables (all optional)

| Variable | Default | Purpose |
|---|---|---|
| `ADVISOR_ENGINE` | `langgraph` | `langgraph` \| `legacy` advisor pipeline |
| `GEMINI_API_KEY` | _(empty)_ | Gemini key for Mastra/ADK agents; falls back to `LLM_API_KEY` |
| `LLM_API_KEY` | _(existing)_ | Existing Gemini key, reused by both agents |
| `LLM_MODEL` | _(existing)_ | Gemini model id, reused by both agents |

## External MCP consumption ("MCP used", Round 3 track C)

The Mastra market-analyst agent can also **consume** an external MCP
server: the official `@modelcontextprotocol/server-filesystem` over
stdio, read-only allowlist, scoped to the repo `docs/` directory,
env-gated by `EXTERNAL_MCP_ENABLED` (off by default; lazy spawn,
timeout, graceful absence). Full details, plus the embeddings
endpoint, outbound webhooks and SSE live notifications from the same
track: [`docs/mcp-used.md`](./mcp-used.md).

## Honest limitations

- Market prices are a dated government-board snapshot, not a live feed;
  no official live API exists (see `docs/MARKET_INFO.md`).
- The 2–3 month price band is an estimate, not a forecast guarantee.
- Agent answers are only as live-verified as the configured Gemini key;
  without one, only the structured fallbacks run.
