// Public, honest capability registry: every AI/tech capability actually
// implemented in this codebase, with where it is visible. No claims beyond
// code: Graph RAG, fine-tuning, n8n, live market prices are NOT claimed.
export interface Capability { id: string; name: string; category: string; visibleAt: string; honestNote: string }
export const CAPABILITIES: Capability[] = [
  { id:'gemini-assistant', name:'Google Gemini 2.5 Flash assistant + vision', category:'LLM', visibleAt:'/app/assistant', honestNote:'Grounded to verified knowledge; honest empty state otherwise.' },
  { id:'langgraph-advisor', name:'LangGraph agentic advisor pipeline', category:'Agent framework', visibleAt:'/api/system/ai-status', honestNote:'Intent routing, corrective retrieval, grounding self-check.' },
  { id:'mastra-agent', name:'Mastra market-analyst agent', category:'Agent framework', visibleAt:'server/src/agents', honestNote:'Additive, env-gated.' },
  { id:'google-adk', name:'Google ADK advisor agent', category:'Agent framework', visibleAt:'server/src/agents', honestNote:'Additive, env-gated.' },
  { id:'vercel-ai-sdk', name:'Vercel AI SDK (@ai-sdk/google)', category:'LLM SDK', visibleAt:'server/package.json', honestNote:'Provider abstraction for Gemini.' },
  { id:'mcp-server', name:'MCP server, 6 read-only tools (stdio + Streamable HTTP)', category:'MCP built', visibleAt:'/mcp', honestNote:'crop_recommendations, market_prices, weather_forecast, pest_risks, yield_estimate, marketplace_listings.' },
  { id:'mcp-filesystem-used', name:'External filesystem MCP server consumed', category:'MCP used', visibleAt:'docs/mcp-used.md', honestNote:'Env-gated, off by default.' },
  { id:'hybrid-rag', name:'Hybrid RAG: pgvector semantic + keyword, RRF fusion, reranker', category:'RAG', visibleAt:'/api/system/ai-status', honestNote:'Contextual + corrective + self-check. Not Graph RAG.' },
  { id:'embeddings-api', name:'Embeddings endpoint', category:'API', visibleAt:'POST /api/embeddings', honestNote:'Gemini embeddings.' },
  { id:'ml-crop', name:'scikit-learn RandomForest crop recommendation (verified lookup)', category:'Classical ML', visibleAt:'/api/geo/crop-recommendations', honestNote:'Served as district+season lookup; never fed live weather.' },
  { id:'insights-ml', name:'Holt forecasting, anomaly detection, k-means segmentation', category:'Classical ML', visibleAt:'officer/admin analytics', honestNote:'Forecast honestly reports insufficient_history.' },
  { id:'ocr-voice', name:'Fertilizer-sack OCR + Bangla voice questions + read-aloud', category:'Multimodal', visibleAt:'/app/assistant', honestNote:'OCR constrained to 16 verified products; no audio stored.' },
  { id:'local-llm', name:'Ollama + llama.cpp local LLMs (Qwen2.5, Gemma2, Llama3.2, Phi-3)', category:'Local LLM', visibleAt:'docs/local-llm-benchmark.md', honestNote:'Benchmarked; production stays Gemini.' },
  { id:'storage', name:'MongoDB Atlas + Neon pgvector + Backblaze B2 + Upstash Redis', category:'Storage', visibleAt:'/api/system/ai-status', honestNote:'Free tiers, live-verified configured.' },
  { id:'viz', name:'Recharts, ECharts, D3, Vega-Lite, Plotly, Chart.js, Leaflet', category:'Visualization', visibleAt:'dashboard/officer/admin/docs', honestNote:'Lazy-loaded in-app.' },
  { id:'realtime', name:'SSE notifications, signed webhooks, Web Push, cron scheduler', category:'Pipelines', visibleAt:'settings/officer', honestNote:'Push needs VAPID keys; honest unconfigured state.' },
  { id:'openapi', name:'OpenAPI 3.1 machine-readable API description', category:'API', visibleAt:'/api/system/openapi.json', honestNote:'Core public endpoints described.' },
  { id:'prometheus-metrics', name:'Prometheus metrics endpoint', category:'Observability', visibleAt:'/api/system/metrics', honestNote:'In-process counters, Prometheus text format.' },
  { id:'opentelemetry', name:'OpenTelemetry tracing API (env-gated)', category:'Observability', visibleAt:'OTEL_TRACING_ENABLED', honestNote:'Spans via @opentelemetry/api; no-op tracer unless enabled with an exporter.' },
  { id:'graphql-gateway', name:'Read-only GraphQL gateway', category:'API', visibleAt:'POST /api/system/graphql', honestNote:'Queries only over verified public services; no mutations.' },
  { id:'feature-flags', name:'Feature flags endpoint', category:'Platform', visibleAt:'/api/system/feature-flags', honestNote:'Booleans only, never env values.' },
  { id:'data-quality', name:'Data-quality checks + RAG eval summary endpoint', category:'Data governance', visibleAt:'/api/system/data-quality', honestNote:'Checks and verbatim eval metrics.' },
  { id:'eval-guardrails', name:'RAG golden-set eval, PII redaction, prompt-injection tests', category:'Evaluation', visibleAt:'docs/eval-results.md', honestNote:'Hit@5 97.6% on 45 questions.' },
];
export function buildCapabilities() {
  return { generatedAt: new Date().toISOString(), count: CAPABILITIES.length, capabilities: CAPABILITIES,
    notClaimed: ['Graph RAG','LLM fine-tuning','n8n/Zapier/Make workflow automation','live market prices','ngrok tunneling','BGE reranker'] };
}
export function buildOpenApi() {
  const paths: Record<string, unknown> = {};
  for (const [p, summary] of [
    ['/api/health','Health check'],['/api/system/ai-status','AI system status'],
    ['/api/system/capabilities','Capability registry'],['/api/geo/crop-recommendations','ML crop recommendations by district+season'],
    ['/api/market','Dated DAM/TCB market snapshot (not live)'],['/api/embeddings','Text embeddings'],
    ['/mcp','MCP Streamable HTTP endpoint (6 tools)'],
  ] as const) paths[p] = { get: { summary, responses: { '200': { description: 'OK' } } } };
  return { openapi: '3.1.0', info: { title: 'AgroMind Climate Coach API', version: '1.0.0',
    description: 'Bangla-first climate-smart farming API. Market prices are a dated government-board snapshot, not live.' }, paths };
}
