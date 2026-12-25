import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

// Resolve server/.env in both source (src/config) and compiled (dist/src/config) layouts.
const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const envCandidates = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), 'server/.env'),
  path.resolve(moduleDir, '../../.env'),
  path.resolve(moduleDir, '../../../.env'),
];
const serverEnvPath = envCandidates.find((candidate) => fs.existsSync(candidate)) ?? envCandidates[2];
dotenv.config({ path: serverEnvPath });

const isTest = process.env.NODE_ENV === 'test';

/**
 * Optional values copied from .env.example (or left blank on Render) arrive
 * as empty strings, not undefined. An empty optional email/URL must mean
 * "not configured", never a boot crash.
 */
const emptyToUndefined = (value: unknown): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;
const optionalEmail = z.preprocess(emptyToUndefined, z.string().trim().email().optional());
const urlWithDefault = (fallback: string) =>
  z.preprocess(emptyToUndefined, z.string().trim().url().default(fallback));
/** Blank optional-with-default values (left empty on Render / copied from
 * .env.example) must fall back to the default, never crash boot. */
const stringWithDefault = (fallback: string) =>
  z.preprocess(emptyToUndefined, z.string().trim().min(1).default(fallback));

export const envSchema = z.object({
  PORT: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(65535).default(5000)),
  NODE_ENV: z.preprocess(emptyToUndefined, z.enum(['development', 'production', 'test']).default('development')),
  // Trimmed: a whitespace-only value is not a URI/secret, and stray
  // spaces pasted around a real value on Render must not change it.
  MONGODB_URI: z.string().trim().min(1, {
    message:
      'MONGODB_URI is required. How to get it: Set up a free cloud cluster at https://www.mongodb.com/cloud/atlas or run local MongoDB (e.g. mongodb://127.0.0.1:27017/agromind).',
  }),
  JWT_SECRET: z.string().trim().min(16, {
    message:
      'JWT_SECRET must be at least 16 characters. How to get it: Generate one using `node -e "console.log(require(\x27crypto\x27).randomBytes(32).toString(\x27hex\x27))"` or `openssl rand -base64 32`.',
  }),
  CLIENT_URL: stringWithDefault('http://localhost:5173'),
  // Production default is Gemini (cloud). 'ollama' switches the text LLM to a
  // locally-running Ollama server for offline/local use — see docs/local-llm.md.
  // With no LLM_* env set, behaviour is exactly as before (Gemini).
  LLM_PROVIDER: z.preprocess(emptyToUndefined, z.enum(['gemini', 'groq', 'ollama', 'openai', 'anthropic', 'mock']).default('gemini')),
  LLM_API_KEY: z.string().optional().default(''),
  LLM_MODEL: stringWithDefault('gemini-3.8-flash'),
  // Groq primary text LLM (when LLM_PROVIDER=groq); Gemini acts as fallback.
  GROQ_API_KEY: z.string().optional(),
  GROQ_MODEL: stringWithDefault('llama-3.3-70b-versatile'),
  // Local LLM (only used when LLM_PROVIDER=ollama). No API key needed.
  OLLAMA_BASE_URL: urlWithDefault('http://127.0.0.1:11434'),
  OLLAMA_MODEL: stringWithDefault('qwen2.5:3b'),
  NASA_POWER_BASE_URL: urlWithDefault('https://power.larc.nasa.gov/api'),
  ADMIN_EMAIL: optionalEmail,
  // Blank (left empty on Render / copied from .env.example) means "not
  // configured", never a boot crash — same rule as optionalEmail above.
  ADMIN_PASSWORD: z.preprocess(emptyToUndefined, z.string().min(8).optional()),
  // The one account that is always super admin: registering or logging in
  // with this email grants the admin role. Set on the server (e.g. Render
  // environment), never in code.
  SUPER_ADMIN_EMAIL: optionalEmail,
  // Web Push (VAPID) keys — optional. Until both keys are set on the server
  // (e.g. Render environment), push notifications stay honestly disabled:
  // subscriptions are stored but nothing is sent. Generate a key pair with:
  //   npx web-push generate-vapid-keys
  // VAPID_SUBJECT is a contact URI for the push service (mailto: or https:).
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().optional(),
  // --- Optional AI subsystems (all optional; zero-env works) ---
  // GET /api/system/ai-status reports the real resulting modes.
  // Plain strings on purpose: a malformed optional value must degrade the
  // subsystem, never crash boot.
  MCP_ENABLED: z.string().optional(),
  MCP_HTTP_PATH: z.string().optional(),
  LANGGRAPH_ENABLED: z.string().optional(),
  MASTRA_ENABLED: z.string().optional(),
  GOOGLE_ADK_ENABLED: z.string().optional(),
  // --- Track 5 storage (all optional, env-gated; see docs/storage.md) ---
  // With NONE of these set the server behaves exactly as before: keyword
  // RAG retrieval, base64 community photos, in-memory cache.
  // Postgres + pgvector (e.g. Neon) for semantic RAG retrieval.
  DATABASE_URL: z.string().optional(),
  // Redis (e.g. Upstash, rediss://…) for forecast/market response cache.
  REDIS_URL: z.string().optional(),
  // Backblaze B2 (S3-compatible) for community photo storage. The first
  // four must be set for B2 mode; otherwise photos stay base64 in
  // MongoDB. B2_PUBLIC_URL is optional: free-tier buckets are private,
  // so photos are served via presigned GET URLs unless a public base
  // URL (public bucket / CDN) is configured here.
  // B2_ENDPOINT is the bucket's S3 endpoint, e.g.
  // https://s3.us-west-004.backblazeb2.com (region is derived from it).
  B2_ENDPOINT: z.string().optional(),
  B2_ACCESS_KEY_ID: z.string().optional(),
  B2_SECRET_ACCESS_KEY: z.string().optional(),
  B2_BUCKET: z.string().optional(),
  B2_PUBLIC_URL: z.string().optional(),
  // Gemini key alias shared by the vector-embedding path (Track 5) and the
  // agent frameworks (Track 3: Mastra market analyst, Google ADK advisor).
  // When unset, the existing LLM_API_KEY is reused (embeddings only if
  // LLM_PROVIDER=gemini); with no key at all, retrieval stays keyword-based
  // and the agents return their honest structured no-LLM fallback.
  GEMINI_API_KEY: z.string().optional(),
  EMBEDDING_MODEL: stringWithDefault('gemini-embedding-001'),
  // Advisor Q&A pipeline engine (Track 3, 2026-12-12): 'langgraph' runs the
  // intent → retrieval → corrective-retry → grounding-self-check StateGraph
  // (services/advisorGraph.ts); 'legacy' runs the original sequential
  // pipeline (services/advisorQa.ts). Both share every step function and
  // produce identical results; the flag is a rollback switch, not a feature
  // gate. Default 'langgraph' — the existing advisor test suite passes
  // unchanged against the graph (see tests/advisorGraph.test.ts parity).
  ADVISOR_ENGINE: z.preprocess(emptyToUndefined, z.enum(['langgraph', 'legacy']).default('langgraph')),
  // --- Round-3 track D: automated flows + formats (all optional) ---
  // In-server scheduler (risk-alert push + market board-check reminder).
  // OFF unless SCHEDULER_ENABLED=true; cron expressions are 5-field,
  // evaluated in SCHEDULER_TIMEZONE. SCHEDULER_CONFIG_PATH may point to a
  // YAML config file (subset in docs/formats.md); env values win over it.
  // See docs/pipelines.md. Plain strings: a malformed optional value must
  // degrade the scheduler, never crash boot.
  SCHEDULER_ENABLED: z.string().optional(),
  SCHEDULER_TIMEZONE: z.string().optional(),
  SCHEDULER_RISK_CRON: z.string().optional(),
  SCHEDULER_MARKET_CRON: z.string().optional(),
  SCHEDULER_RISK_COOLDOWN_HOURS: z.string().optional(),
  SCHEDULER_CONFIG_PATH: z.string().optional(),
  // Opt-in JSONL eval/benchmark log path (outcomes only, no user content).
  EVAL_LOG_PATH: z.string().optional(),
  // --- Round 3 track C (all optional, env-gated; zero-env = unchanged) ---
  // External MCP consumption: when EXTERNAL_MCP_ENABLED is truthy the
  // Mastra market-analyst agent may read AgroMind docs through the
  // official @modelcontextprotocol/server-filesystem over stdio, scoped
  // to EXTERNAL_MCP_DOCS_DIR (default: repo docs/). See docs/mcp-used.md.
  EXTERNAL_MCP_ENABLED: z.string().optional(),
  EXTERNAL_MCP_DOCS_DIR: z.string().optional(),
  EXTERNAL_MCP_TIMEOUT_MS: z.string().optional(),
  EXTERNAL_MCP_SERVER_ENTRY: z.string().optional(),
  // Extra external MCP servers (fetch via uvx + sequential-thinking via
  // npx; agents/externalMcpExtra.ts, docs/mcp-used.md). Off unless
  // EXTERNAL_MCP_EXTRA_ENABLED is truthy; spawn may download packages.
  EXTERNAL_MCP_EXTRA_ENABLED: z.string().optional(),
  EXTERNAL_MCP_EXTRA_TIMEOUT_MS: z.string().optional(),
  // Outbound webhooks: dispatch stays off until WEBHOOKS_ENABLED is
  // truthy (registrations + explicit owner test deliveries still work).
  WEBHOOKS_ENABLED: z.string().optional(),
  // --- Round 3 Track A: token optimization + RAG upgrades (all optional) ---
  // Zero new env = behaviour exactly as before this track. Plain strings on
  // purpose: a malformed optional value degrades the feature, never boot.
  // Gemini explicit context caching (cachedContents API). '1' enables;
  // any cache error falls back to the uncached request.
  GEMINI_CONTEXT_CACHE: z.string().optional(),
  GEMINI_CACHE_TTL_SECONDS: z.string().optional(),
  GEMINI_CACHE_MIN_TOKENS: z.string().optional(),
  // Cheap-model routing: '1' lets simple intents use LLM_CHEAP_MODEL.
  LLM_MODEL_ROUTING: z.string().optional(),
  LLM_CHEAP_MODEL: z.string().optional(),
  // Sliding-window history: turns kept when the client sends history.
  ADVISOR_HISTORY_TURNS: z.string().optional(),
  // HyDE query rewriting in the advisor graph. Default off: it costs an
  // extra LLM call per question, so it is opt-in (see docs/rag-token-optimization.md).
  ADVISOR_HYDE: z.string().optional(),
  // Hybrid keyword+vector search (RRF fusion). Needs pgvector configured.
  RAG_HYBRID_SEARCH: z.string().optional(),
  // Reranking of retrieved chunks: '1' = lexical-embedding rerank;
  // RAG_RERANK_BGE='1' additionally tries a local BGE cross-encoder via
  // the optional @huggingface/transformers package (not a dependency;
  // absence falls back to lexical-embedding, honestly labelled).
  RAG_RERANK: z.string().optional(),
  RAG_RERANK_BGE: z.string().optional(),
  RAG_BGE_MODEL: z.string().optional(),
  // Ingest-time semantic dedup cosine threshold (default 0.95 in code).
  RAG_DEDUP_THRESHOLD: z.string().optional(),
  // Ingest-time semantic chunking of long knowledge texts ('1' enables).
  RAG_SEMANTIC_CHUNKING: z.string().optional(),
  // Read directly via process.env (logger/observability/ADK alias keys);
  // declared here so the schema is the complete env inventory.
  LOG_LEVEL: z.string().optional(),
  OTEL_TRACING_ENABLED: z.string().optional(),
  GOOGLE_API_KEY: z.string().optional(),
  GOOGLE_GENAI_API_KEY: z.string().optional(),
});

export type EnvConfig = z.infer<typeof envSchema>;

function loadEnv(): EnvConfig {
  // If in test mode and variables are not supplied, populate safe defaults
  if (isTest) {
    process.env.MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/agromind_test';
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_key_minimum_length_32_chars';
  }

  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    const errorIssues = result.error.issues;
    const formattedErrors = errorIssues
      .map((issue) => {
        const path = issue.path.join('.');
        return `  ❌ [${path}]: ${issue.message}`;
      })
      .join('\n');

    const errorMessage = `
================================================================================
🚨 AGROMIND CLIMATE COACH - CONFIGURATION ERROR
================================================================================
The server failed to start because the following required environment variable(s)
are missing or invalid:

${formattedErrors}

To resolve this:
1. Copy server/.env.example to server/.env:
   cp server/.env.example server/.env
2. Fill in the missing values as described above.
================================================================================
`;
    // Fail-fast with clear human-readable guidance
    console.error(errorMessage);
    if (!isTest) {
      process.exit(1);
    }
    throw new Error(errorMessage);
  }

  return result.data;
}

export const env = loadEnv();
