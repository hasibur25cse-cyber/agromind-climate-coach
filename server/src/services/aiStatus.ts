import { createRequire } from 'node:module';
import { getStorageModes } from './storageModes.js';

/**
 * Visible AI system status (Track 8).
 *
 * Every value here is derived at request time from real runtime signals:
 * environment variables that gate optional subsystems, whether an agent
 * framework package is actually installed, and explicit registrations from
 * other tracks at integration time. Nothing is invented: a subsystem that
 * is not configured reports itself as not enabled / keyword / memory /
 * mongodb-base64, and the client labels it honestly.
 *
 * Integration registry (for the MCP / agents / storage / local-LLM tracks):
 *  - MCP track: after mounting the MCP server, call
 *    `registerMcpTools([...toolNames], { enabled: true })`, or set
 *    MCP_ENABLED=true in the deployment environment.
 *  - Agent tracks: availability is auto-detected from the framework package
 *    being installed or from LANGGRAPH_ENABLED / MASTRA_ENABLED /
 *    GOOGLE_ADK_ENABLED. A track that wires an engine differently can call
 *    `registerAgentAvailability('langgraph', true)`.
 *  - RAG / cache / storage modes come from getStorageModes() (Track 5),
 *    the same source the services themselves use, so the report cannot
 *    drift from behaviour (e.g. vector needs DATABASE_URL *and* an
 *    embedding key; B2 needs all five B2_* vars).
 *  - Integration (2026-12-12): app.ts registers the real MCP tools as
 *    enabled after mounting /mcp; the advisor-engine default mirrors
 *    env.ts ('langgraph', Track 3).
 */

// Only these two engines can actually run the advisor pipeline: env.ts
// validates ADVISOR_ENGINE as exactly this enum (anything else fails
// boot), and advisorQa dispatches legacy vs LangGraph. Mastra / Google
// ADK are separate additive agents (/api/agents/*), never the advisor
// engine, so they must not be reportable as the active engine here.
export type AdvisorEngine = 'legacy' | 'langgraph';
export type AgentId = 'langgraph' | 'mastra' | 'google-adk';
export type AgentAvailabilitySource = 'env' | 'dependency' | 'advisor-engine' | 'registered' | 'none';

export interface AgentStatus {
  id: AgentId;
  label: string;
  /** True only when an env flag, an installed package, the selected
   *  advisor engine, or an explicit registration says so. */
  available: boolean;
  /** True when ADVISOR_ENGINE selects this framework. */
  active: boolean;
  source: AgentAvailabilitySource;
  /** Env var that can mark this agent available. */
  envVar: string;
}

export interface AiStatus {
  llmProvider: string;
  llmModel: string;
  llmConfigured: boolean;
  advisorEngine: AdvisorEngine;
  mcp: {
    enabled: boolean;
    httpPath: string;
    transports: string[];
    /** Registered tool names. Until the MCP track registers its real tools
     *  (or sets MCP_ENABLED), these are the planned tool names and
     *  `enabled` stays false — the client must label them as planned. */
    tools: string[];
    /** Every mounted MCP server (main + market + officer). */
    servers: Array<{ name: string; httpPath: string; tools: string[] }>;
  };
  agents: AgentStatus[];
  ragMode: 'vector(pgvector)' | 'keyword';
  /** Round 3 Track A token-optimization + RAG upgrade modes (env-derived). */
  tokenOptimization: {
    geminiContextCache: boolean;
    cheapModelRouting: boolean;
    cheapModel: string;
    historyWindowTurns: number;
  };
  ragUpgrades: {
    hybridSearch: boolean;
    hyde: boolean;
    rerank: 'off' | 'lexical-embedding' | 'bge-attempted-lexical-fallback';
    semanticDedupThreshold: number;
    semanticChunking: boolean;
  };
  cacheMode: 'redis' | 'memory';
  objectStorage: 'b2' | 'mongodb-base64';
  localLlm: {
    ollamaConfigured: boolean;
    benchmarkDoc: string;
  };
  /** Round 3 track C integrations, from the same env flags the
   *  services themselves read (docs/mcp-used.md). */
  integrations: {
    externalMcp: {
      /** EXTERNAL_MCP_ENABLED truthy; availability is probed at
       *  GET /api/agents/external-mcp/status, not claimed here. */
      enabled: boolean;
      server: string;
      transport: 'stdio';
    };
    webhooks: { dispatchEnabled: boolean };
    embeddings: { configured: boolean; endpoint: string };
    sse: { enabled: boolean; path: string };
  };
  version: string;
  commit: string | null;
  generatedAt: string;
}

/** Planned MCP tool names (static list; replaced/extended via registerMcpTools). */
export const PLANNED_MCP_TOOLS = [
  'crop_recommendations',
  'market_prices',
  'weather_forecast',
  'pest_risks',
  'yield_estimate',
  'marketplace_listings',
] as const;

const AGENT_DEFINITIONS: Array<{
  id: AgentId;
  label: string;
  envVar: string;
  packages: string[];
}> = [
  {
    id: 'langgraph',
    label: 'LangGraph',
    envVar: 'LANGGRAPH_ENABLED',
    packages: ['@langchain/langgraph'],
  },
  { id: 'mastra', label: 'Mastra', envVar: 'MASTRA_ENABLED', packages: ['@mastra/core'] },
  {
    id: 'google-adk',
    label: 'Google ADK',
    envVar: 'GOOGLE_ADK_ENABLED',
    packages: ['@google/adk'],
  },
];

const ADVISOR_ENGINES: AdvisorEngine[] = ['legacy', 'langgraph'];

/** All three mounted MCP servers (app.ts), read-only, stdio + HTTP each. */
export const MCP_SERVERS = [
  {
    name: 'agromind-climate-coach',
    httpPath: '/mcp',
    tools: [
      'crop_recommendations',
      'market_prices',
      'weather_forecast',
      'pest_risks',
      'yield_estimate',
      'marketplace_listings',
    ],
  },
  {
    name: 'agromind-market-mcp',
    httpPath: '/mcp-market',
    tools: ['market_prices', 'price_history', 'yield_estimate'],
  },
  {
    name: 'agromind-officer-mcp',
    httpPath: '/mcp-officer',
    tools: ['district_directory', 'crop_recommendations', 'pest_risks', 'weather_forecast'],
  },
] as const;

// --- Integration registry -------------------------------------------------

const registeredMcpTools = new Set<string>(PLANNED_MCP_TOOLS);
let registeredMcpEnabled: boolean | null = null;
const registeredAgentAvailability = new Map<AgentId, boolean>();

/** Called by the MCP track once its server is mounted. */
export function registerMcpTools(
  toolNames: readonly string[],
  options: { enabled?: boolean } = {},
): void {
  for (const name of toolNames) {
    if (name.trim()) registeredMcpTools.add(name.trim());
  }
  if (options.enabled !== undefined) registeredMcpEnabled = options.enabled;
}

/** Called by an agent track whose wiring env/package detection cannot see. */
export function registerAgentAvailability(id: AgentId, available: boolean): void {
  registeredAgentAvailability.set(id, available);
}

/** Test helper: restore the registry to its planned-tools-only default. */
export function resetAiStatusRegistry(): void {
  registeredMcpTools.clear();
  for (const name of PLANNED_MCP_TOOLS) registeredMcpTools.add(name);
  registeredMcpEnabled = null;
  registeredAgentAvailability.clear();
}

// --- Detection helpers ----------------------------------------------------

type EnvLike = Record<string, string | undefined>;

function hasValue(value: string | undefined): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

function isTruthy(value: string | undefined): boolean {
  return hasValue(value) && ['1', 'true', 'yes', 'on'].includes(value!.trim().toLowerCase());
}

const nodeRequire = createRequire(import.meta.url);

function defaultPackageExists(packageName: string): boolean {
  try {
    nodeRequire.resolve(packageName);
    return true;
  } catch {
    return false;
  }
}

export interface BuildAiStatusOptions {
  /** Injectable for tests; defaults to real node_modules resolution. */
  packageExists?: (packageName: string) => boolean;
  now?: () => Date;
}

export function buildAiStatus(
  envLike: EnvLike = process.env,
  options: BuildAiStatusOptions = {},
): AiStatus {
  const packageExists = options.packageExists ?? defaultPackageExists;

  // Defaults mirror server/src/config/env.ts (LLM_PROVIDER / LLM_MODEL).
  const llmProvider = (envLike.LLM_PROVIDER?.trim().toLowerCase() || 'gemini') as string;
  // Report the model that will actually be called: a retired configured
  // model (e.g. gemini-2.5-flash left in Render env — the 2.0/2.5 flash
  // family 404s for new users, verified live 2026-12-15) is skipped by
  // the fallback chain in services/llm.ts, which starts at
  // gemini-3.8-flash. Regex mirrors RETIRED_GEMINI_MODEL there.
  const configuredModel = envLike.LLM_MODEL?.trim() || 'gemini-3.8-flash';
  const llmModel =
    llmProvider === 'groq'
      ? (() => {
          const configuredGroq = envLike.GROQ_MODEL?.trim() || 'openai/gpt-oss-120b';
          return /^llama-3\.3-70b-versatile$/i.test(configuredGroq)
            ? 'openai/gpt-oss-120b'
            : configuredGroq;
        })()
      : /^gemini-(1\.0|1\.5)(-|$)|^gemini-(2\.0|2\.5)-flash(-lite)?(-|$)|^gemini-pro(-vision)?$/.test(
            configuredModel.toLowerCase(),
          )
        ? 'gemini-3.8-flash'
        : configuredModel;
  // Mirrors isLlmConfigured() in services/llm.ts without exposing the key:
  // Gemini needs a key; Groq uses its key (with Gemini fallback); local Ollama needs none.
  const llmConfigured =
    (llmProvider === 'gemini' &&
      (hasValue(envLike.LLM_API_KEY) || hasValue(envLike.GEMINI_API_KEY))) ||
    (llmProvider === 'groq' &&
      (hasValue(envLike.GROQ_API_KEY) ||
        hasValue(envLike.LLM_API_KEY) ||
        hasValue(envLike.GEMINI_API_KEY))) ||
    llmProvider === 'ollama';

  const rawEngine = envLike.ADVISOR_ENGINE?.trim().toLowerCase();
  // Default mirrors env.ts / advisorQa dispatch: 'langgraph' (Track 3);
  // 'legacy' is only the explicit rollback value.
  const advisorEngine: AdvisorEngine = ADVISOR_ENGINES.includes(rawEngine as AdvisorEngine)
    ? (rawEngine as AdvisorEngine)
    : 'langgraph';

  const mcpEnabled = registeredMcpEnabled ?? isTruthy(envLike.MCP_ENABLED);

  const agents: AgentStatus[] = AGENT_DEFINITIONS.map((definition) => {
    const active = advisorEngine === definition.id;
    let available = false;
    let source: AgentAvailabilitySource = 'none';
    if (registeredAgentAvailability.has(definition.id)) {
      available = registeredAgentAvailability.get(definition.id) === true;
      source = available ? 'registered' : 'none';
    } else if (isTruthy(envLike[definition.envVar])) {
      available = true;
      source = 'env';
    } else if (definition.packages.some((pkg) => packageExists(pkg))) {
      available = true;
      source = 'dependency';
    } else if (active) {
      available = true;
      source = 'advisor-engine';
    }
    return {
      id: definition.id,
      label: definition.label,
      available,
      active,
      source,
      envVar: definition.envVar,
    };
  });

  const storage = getStorageModes(envLike);

  const commit =
    envLike.RENDER_GIT_COMMIT?.trim() ||
    envLike.GIT_COMMIT?.trim() ||
    envLike.COMMIT_SHA?.trim() ||
    null;

  return {
    llmProvider,
    llmModel,
    llmConfigured,
    advisorEngine,
    mcp: {
      enabled: mcpEnabled,
      httpPath: envLike.MCP_HTTP_PATH?.trim() || '/mcp',
      transports: ['streamable-http', 'stdio'],
      tools: [...registeredMcpTools],
      servers: MCP_SERVERS.map((s) => ({ name: s.name, httpPath: s.httpPath, tools: [...s.tools] })),
    },
    agents,
    ragMode: storage.vector.configured ? 'vector(pgvector)' : 'keyword',
    tokenOptimization: {
      geminiContextCache: envLike.GEMINI_CONTEXT_CACHE === '1',
      cheapModelRouting: envLike.LLM_MODEL_ROUTING === '1',
      cheapModel: (() => {
        const configuredCheap = envLike.LLM_CHEAP_MODEL?.trim();
        return configuredCheap &&
          !/^gemini-(1\.0|1\.5)(-|$)|^gemini-(2\.0|2\.5)-flash(-lite)?(-|$)|^gemini-pro(-vision)?$/.test(
            configuredCheap.toLowerCase(),
          )
          ? configuredCheap
          : 'gemini-3.5-flash-lite';
      })(),
      historyWindowTurns: (() => {
        const raw = Number(envLike.ADVISOR_HISTORY_TURNS);
        return Number.isFinite(raw) && raw > 0 ? Math.min(Math.floor(raw), 20) : 6;
      })(),
    },
    ragUpgrades: {
      hybridSearch: envLike.RAG_HYBRID_SEARCH === '1' && storage.vector.configured,
      hyde: envLike.ADVISOR_HYDE === '1',
      // BGE is never claimed from env alone: the optional package must
      // actually load and score (meta.rerankMode is the runtime proof).
      rerank:
        envLike.RAG_RERANK !== '1'
          ? 'off'
          : envLike.RAG_RERANK_BGE === '1'
            ? 'bge-attempted-lexical-fallback'
            : 'lexical-embedding',
      semanticDedupThreshold: (() => {
        const raw = Number(envLike.RAG_DEDUP_THRESHOLD);
        return Number.isFinite(raw) && raw > 0 && raw <= 1 ? raw : 0.95;
      })(),
      semanticChunking: envLike.RAG_SEMANTIC_CHUNKING === '1',
    },
    cacheMode: storage.cache.configured ? 'redis' : 'memory',
    objectStorage: storage.objectStorage.configured ? 'b2' : 'mongodb-base64',
    localLlm: {
      // OLLAMA_BASE_URL has a localhost default in env.ts, so selecting
      // the ollama provider also counts as configured.
      ollamaConfigured: hasValue(envLike.OLLAMA_BASE_URL) || llmProvider === 'ollama',
      benchmarkDoc: 'docs/local-llm-benchmark.md',
    },
    integrations: {
      externalMcp: {
        enabled: isTruthy(envLike.EXTERNAL_MCP_ENABLED),
        server: '@modelcontextprotocol/server-filesystem',
        transport: 'stdio',
      },
      webhooks: { dispatchEnabled: isTruthy(envLike.WEBHOOKS_ENABLED) },
      embeddings: {
        configured:
          storage.vector.embeddingsConfigured ||
          hasValue(envLike.GEMINI_API_KEY) ||
          (llmProvider === 'gemini' && hasValue(envLike.LLM_API_KEY)),
        endpoint: '/api/embeddings',
      },
      sse: { enabled: true, path: '/api/events/stream' },
    },
    version: '1.0.0',
    commit,
    generatedAt: (options.now?.() ?? new Date()).toISOString(),
  };
}
