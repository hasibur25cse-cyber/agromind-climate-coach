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

export type AdvisorEngine = 'legacy' | 'langgraph' | 'mastra' | 'google-adk';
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
  };
  agents: AgentStatus[];
  ragMode: 'vector(pgvector)' | 'keyword';
  cacheMode: 'redis' | 'memory';
  objectStorage: 'b2' | 'mongodb-base64';
  localLlm: {
    ollamaConfigured: boolean;
    benchmarkDoc: string;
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

const ADVISOR_ENGINES: AdvisorEngine[] = ['legacy', 'langgraph', 'mastra', 'google-adk'];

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
  const llmModel = envLike.LLM_MODEL?.trim() || 'gemini-1.5-flash';
  // Mirrors isLlmConfigured() in services/llm.ts without exposing the key:
  // Gemini needs a key; local Ollama needs none (model has a default).
  const llmConfigured =
    (llmProvider === 'gemini' && hasValue(envLike.LLM_API_KEY)) || llmProvider === 'ollama';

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
    },
    agents,
    ragMode: storage.vector.configured ? 'vector(pgvector)' : 'keyword',
    cacheMode: storage.cache.configured ? 'redis' : 'memory',
    objectStorage: storage.objectStorage.configured ? 'b2' : 'mongodb-base64',
    localLlm: {
      // OLLAMA_BASE_URL has a localhost default in env.ts, so selecting
      // the ollama provider also counts as configured.
      ollamaConfigured: hasValue(envLike.OLLAMA_BASE_URL) || llmProvider === 'ollama',
      benchmarkDoc: 'docs/local-llm-benchmark.md',
    },
    version: '1.0.0',
    commit,
    generatedAt: (options.now?.() ?? new Date()).toISOString(),
  };
}
