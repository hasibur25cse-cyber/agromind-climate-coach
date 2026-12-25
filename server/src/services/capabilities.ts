// Public, honest capability registry: every AI/tech capability actually
// implemented in this codebase, with where it is visible. No claims beyond
// code: Graph RAG, fine-tuning, n8n, live market prices are NOT claimed.
export interface Capability { id: string; name: string; category: string; visibleAt: string; honestNote: string }
export const CAPABILITIES: Capability[] = [
  { id:'gemini-assistant', name:'Google Gemini 3.8 Flash assistant + vision (3.5 Flash-Lite fallback)', category:'LLM', visibleAt:'/app/assistant', honestNote:'Grounded answers cite verified chunks when retrieved; general questions get a direct answer marked ungrounded, with no sources.' },
  { id:'langgraph-advisor', name:'LangGraph agentic advisor pipeline', category:'Agent framework', visibleAt:'/api/system/ai-status', honestNote:'Intent routing, corrective retrieval, grounding self-check.' },
  { id:'mastra-agent', name:'Mastra market-analyst agent', category:'Agent framework', visibleAt:'server/src/agents', honestNote:'Additive; signed-in route, not env-gated.' },
  { id:'google-adk', name:'Google ADK advisor agent', category:'Agent framework', visibleAt:'server/src/agents', honestNote:'Additive; signed-in route, not env-gated.' },
  { id:'vercel-ai-sdk', name:'Vercel AI SDK (@ai-sdk/google)', category:'LLM SDK', visibleAt:'server/package.json', honestNote:'Provider abstraction for Gemini.' },
  { id:'mcp-server', name:'MCP server, 6 read-only tools (stdio + Streamable HTTP)', category:'MCP built', visibleAt:'/mcp', honestNote:'crop_recommendations, market_prices, weather_forecast, pest_risks, yield_estimate, marketplace_listings.' },
  { id:'mcp-extra-servers', name:'Audience MCP servers: market (3 tools) + officer (4 tools), stdio + Streamable HTTP', category:'MCP built', visibleAt:'/mcp-market, /mcp-officer', honestNote:'Read-only, same verified data: market_prices/price_history/yield_estimate and district_directory/crop_recommendations/pest_risks/weather_forecast.' },
  { id:'mcp-filesystem-used', name:'External filesystem MCP server consumed', category:'MCP used', visibleAt:'docs/mcp-used.md', honestNote:'Env-gated, off by default.' },
  { id:'hybrid-rag', name:'Hybrid RAG: pgvector semantic + keyword, RRF fusion, reranker', category:'RAG', visibleAt:'/api/system/ai-status', honestNote:'Contextual + corrective + self-check. Hybrid search and reranker are env-gated (RAG_HYBRID_SEARCH/RAG_RERANK; enabled in production); HyDE is env-gated and off by default. Not Graph RAG.' },
  { id:'embeddings-api', name:'Embeddings endpoint', category:'API', visibleAt:'POST /api/embeddings', honestNote:'Gemini embeddings; requires a configured Gemini API key.' },
  { id:'ml-crop', name:'Offline-trained RandomForest crop model, served as dataset-profile lookup', category:'Classical ML', visibleAt:'/api/geo/crop-recommendations', honestNote:'Trained offline (scikit-learn); the API serves a district+season lookup of dataset profiles, never fed live weather.' },
  { id:'insights-ml', name:'Holt forecasting, anomaly detection, k-means segmentation', category:'Classical ML', visibleAt:'officer/admin analytics', honestNote:'Forecast honestly reports insufficient_history.' },
  { id:'ocr-voice', name:'Fertilizer-sack OCR + Bangla voice questions + read-aloud', category:'Multimodal', visibleAt:'/app/assistant', honestNote:'OCR constrained to 16 verified products; no audio stored.' },
  { id:'local-llm', name:'Ollama + llama.cpp local LLMs (Qwen2.5, Gemma2, Llama3.2, Phi-3)', category:'Local LLM', visibleAt:'docs/local-llm-benchmark.md', honestNote:'Benchmarked; production stays Gemini.' },
  { id:'storage', name:'MongoDB Atlas + Neon pgvector + Backblaze B2 + Upstash Redis', category:'Storage', visibleAt:'/api/system/ai-status', honestNote:'Free tiers; each store is env-gated and degrades honestly when not configured.' },
  { id:'viz', name:'Recharts, ECharts, D3, Vega-Lite, Plotly, Chart.js, Leaflet', category:'Visualization', visibleAt:'dashboard/officer/admin/docs', honestNote:'Lazy-loaded in-app.' },
  { id:'realtime', name:'SSE notifications, signed webhooks, Web Push, cron scheduler', category:'Pipelines', visibleAt:'settings/officer', honestNote:'Push needs VAPID keys and the cron scheduler needs SCHEDULER_ENABLED; both have honest unconfigured states.' },
  { id:'openapi', name:'OpenAPI 3.1 machine-readable API description', category:'API', visibleAt:'/api/system/openapi.json', honestNote:'Core public endpoints described.' },
  { id:'prometheus-metrics', name:'Prometheus metrics endpoint', category:'Observability', visibleAt:'/api/system/metrics', honestNote:'In-process counters, Prometheus text format.' },
  { id:'opentelemetry', name:'OpenTelemetry tracing API only (env-gated, no exporter by default)', category:'Observability', visibleAt:'OTEL_TRACING_ENABLED', honestNote:'API only: spans via @opentelemetry/api, no exporter bundled, no-op tracer by default; nothing is sent anywhere unless an operator adds an exporter.' },
  { id:'graphql-gateway', name:'Read-only GraphQL gateway', category:'API', visibleAt:'POST /api/system/graphql', honestNote:'Queries only over verified public services; no mutations.' },
  { id:'feature-flags', name:'Feature flags endpoint', category:'Platform', visibleAt:'/api/system/feature-flags', honestNote:'Booleans only, never env values.' },
  { id:'data-quality', name:'Data-quality checks + RAG eval summary endpoint', category:'Data governance', visibleAt:'/api/system/data-quality', honestNote:'District/upazila counts and price-stamp checks computed live from shipped data; eval metrics verbatim.' },
  { id:'prefect-workflow', name:'Prefect market-refresh check flow (daily board check)', category:'Pipelines', visibleAt:'workflows/prefect_market_refresh.py', honestNote:'External script, not run by the API server. Checks DAM/TCB board reachability and writes a diff report behind a human-approval gate; never publishes prices. Also runs as plain Python without Prefect.' },
  { id:'eval-guardrails', name:'RAG golden-set eval, PII redaction, prompt-injection tests', category:'Evaluation', visibleAt:'docs/eval-results.md', honestNote:'Hit@5 97.6% (40/41 positive questions, keyword path, eval 2026-12-12; 45-question golden set).' },
];
export function buildCapabilities() {
  return { generatedAt: new Date().toISOString(), count: CAPABILITIES.length, capabilities: CAPABILITIES,
    notClaimed: ['Graph RAG','LLM fine-tuning','n8n/Zapier/Make workflow automation','live market prices','ngrok tunneling','BGE reranker'] };
}
export function buildOpenApi() {
  const paths: Record<string, Record<string, unknown>> = {};
  // Method + path must match the real mounted routes (app.ts): e.g. the
  // market snapshot lives at /api/market/crops (GET /api/market is 404),
  // embeddings are POST-only, and the MCP endpoints are POST-only (GET 405).
  for (const [method, p, summary] of [
    ['get','/api/health','Health check'],['get','/api/system/ai-status','AI system status'],
    ['get','/api/system/ai-diagnostics','Last AI failures (model/status only, no secrets)'],
    ['get','/api/system/capabilities','Capability registry'],['get','/api/system/openapi.json','OpenAPI 3.1 description'],
    ['get','/api/system/metrics','Prometheus metrics (text format)'],
    ['get','/api/system/feature-flags','Boolean feature flags (never env values)'],
    ['get','/api/system/data-quality','Data-quality checks + RAG eval summary'],
    ['post','/api/system/graphql','Read-only GraphQL gateway (queries only, no mutations)'],
    ['get','/api/geo/crop-recommendations','ML crop recommendations by district+season'],
    ['get','/api/market/crops','Dated DAM/TCB market snapshot (not live)'],
    ['get','/api/embeddings/status','Embeddings configuration status'],
    ['post','/api/embeddings','Text embeddings'],
    ['get','/api/marketplace/listings','Marketplace listings (authentication required; 401 when logged out)'],
    ['post','/mcp','MCP Streamable HTTP endpoint (6 tools, POST only)'],
    ['post','/mcp-market','Market MCP Streamable HTTP endpoint (3 tools, POST only)'],
    ['post','/mcp-officer','Officer MCP Streamable HTTP endpoint (4 tools, POST only)'],
  ] as const) {
    paths[p] = { ...(paths[p] ?? {}), [method]: { summary, responses: { '200': { description: 'OK' } } } };
  }
  return { openapi: '3.1.0', info: { title: 'AgroMind Climate Coach API', version: '1.0.0',
    description: 'Bangla-first climate-smart farming API. Market prices are a dated government-board snapshot, not live.' }, paths };
}
