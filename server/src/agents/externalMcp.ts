import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { logger } from '../config/logger.js';

/**
 * External MCP consumption ("MCP used", Round 3 track C).
 *
 * AgroMind already *serves* MCP (src/mcp/, POST /mcp + stdio). This
 * module is the other direction: our agent stack *consumes* an external,
 * official MCP server — @modelcontextprotocol/server-filesystem — over
 * stdio, scoped to a single read-only documents directory, so the
 * Mastra market-analyst agent can consult AgroMind's own project docs
 * (docs/AGENT_FRAMEWORKS.md etc.) through real MCP tool calls.
 *
 * Safety / honesty rules:
 * - Env-gated: nothing is spawned unless EXTERNAL_MCP_ENABLED is truthy.
 *   Zero new env = current behaviour, byte for byte.
 * - Lazy spawn: the child process starts on first use, never at boot.
 * - Read-only allowlist: only list/read/search tools are exposed to the
 *   agent; the filesystem server's write/edit/move/create tools are
 *   filtered out even though the server offers them.
 * - Path scoping: the server is launched with exactly one allowed
 *   directory (EXTERNAL_MCP_DOCS_DIR, default the repo docs/ folder)
 *   and every `path` argument is additionally checked here to resolve
 *   inside that directory before the call is made.
 * - Timeout + graceful absence: connect/call timeouts and any spawn
 *   failure return an honest `available: false` result; the agent then
 *   runs with its existing tools only. Nothing is faked.
 */

export const EXTERNAL_MCP_SERVER_PACKAGE = '@modelcontextprotocol/server-filesystem';

/** Read-only tools we allow the agent to use (write tools are excluded). */
export const EXTERNAL_MCP_READONLY_TOOLS = [
  'list_allowed_directories',
  'list_directory',
  'directory_tree',
  'get_file_info',
  'read_text_file',
  'read_file', // older server versions name it this
  'search_files',
] as const;

const DEFAULT_TIMEOUT_MS = 30_000;

export function isExternalMcpEnabled(
  source: Record<string, string | undefined> = process.env,
): boolean {
  const value = source.EXTERNAL_MCP_ENABLED?.trim().toLowerCase();
  return value === '1' || value === 'true' || value === 'yes' || value === 'on';
}

function resolveTimeoutMs(source: Record<string, string | undefined>): number {
  const parsed = Number(source.EXTERNAL_MCP_TIMEOUT_MS);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_TIMEOUT_MS;
  return Math.min(60_000, Math.max(1_000, Math.floor(parsed)));
}

const moduleDir = path.dirname(fileURLToPath(import.meta.url));

/** Default scope: the repository docs/ directory (source + dist layouts). */
export function defaultExternalMcpDocsDir(): string {
  const candidates = [
    path.resolve(process.cwd(), 'docs'),
    path.resolve(process.cwd(), '..', 'docs'),
    path.resolve(moduleDir, '..', '..', '..', 'docs'), // server/src/agents -> repo/docs
    path.resolve(moduleDir, '..', '..', '..', '..', 'docs'), // server/dist/src/agents
  ];
  return candidates.find((candidate) => fs.existsSync(candidate)) ?? candidates[2];
}

export interface ExternalMcpToolInfo {
  name: string;
  description: string;
}

export interface ExternalMcpStatus {
  enabled: boolean;
  available: boolean;
  server: string;
  transport: 'stdio';
  docsDir: string;
  tools: ExternalMcpToolInfo[];
  error: string | null;
}

/** Minimal client surface we use (the real SDK Client satisfies this). */
export interface ExternalMcpClientLike {
  listTools(): Promise<{ tools: Array<{ name: string; description?: string }> }>;
  callTool(params: {
    name: string;
    arguments?: Record<string, unknown>;
  }): Promise<unknown>;
  close(): Promise<void>;
}

export interface ExternalMcpOptions {
  /** Override env gating (tests). Default: read EXTERNAL_MCP_ENABLED. */
  enabled?: boolean;
  /** Override the scoped directory. Default: EXTERNAL_MCP_DOCS_DIR or repo docs/. */
  docsDir?: string;
  timeoutMs?: number;
  /** Override client creation (tests). Default: spawn the real server. */
  clientFactory?: (docsDir: string, timeoutMs: number) => Promise<ExternalMcpClientLike>;
  env?: Record<string, string | undefined>;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${timeoutMs}ms`)),
      timeoutMs,
    );
    timer.unref?.();
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Resolve how to launch the installed filesystem server without npx
 * (no network, no surprise downloads at runtime): read its package.json
 * bin entry and run it with the current Node. Falls back to the
 * workspace .bin shim, then to an explicit EXTERNAL_MCP_SERVER_ENTRY.
 */
export function resolveExternalMcpLaunch(
  env: Record<string, string | undefined> = process.env,
): { command: string; args: string[] } {
  const entryOverride = env.EXTERNAL_MCP_SERVER_ENTRY?.trim();
  if (entryOverride) return { command: process.execPath, args: [entryOverride] };

  const nodeRequire = createRequire(import.meta.url);
  try {
    const packageJsonPath = nodeRequire.resolve(`${EXTERNAL_MCP_SERVER_PACKAGE}/package.json`);
    const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')) as {
      bin?: string | Record<string, string>;
    };
    const binEntry =
      typeof packageJson.bin === 'string'
        ? packageJson.bin
        : packageJson.bin?.['mcp-server-filesystem'] ??
          Object.values(packageJson.bin ?? {})[0];
    if (binEntry) {
      return {
        command: process.execPath,
        args: [path.resolve(path.dirname(packageJsonPath), binEntry)],
      };
    }
  } catch {
    // fall through to .bin shim
  }
  const binCandidates = [
    path.resolve(process.cwd(), 'node_modules', '.bin', 'mcp-server-filesystem'),
    path.resolve(process.cwd(), '..', 'node_modules', '.bin', 'mcp-server-filesystem'),
    path.resolve(moduleDir, '..', '..', '..', 'node_modules', '.bin', 'mcp-server-filesystem'),
  ];
  const shim = binCandidates.find((candidate) => fs.existsSync(candidate));
  if (shim) return { command: shim, args: [] };
  throw new Error(
    `${EXTERNAL_MCP_SERVER_PACKAGE} is not installed (no package bin or .bin shim found)`,
  );
}

async function spawnFilesystemClient(
  docsDir: string,
  timeoutMs: number,
  env: Record<string, string | undefined>,
): Promise<ExternalMcpClientLike> {
  // Dynamic imports: the MCP client SDK loads only when the feature is
  // actually enabled and first used — boot never pays for it.
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StdioClientTransport } = await import('@modelcontextprotocol/sdk/client/stdio.js');
  const launch = resolveExternalMcpLaunch(env);
  const transport = new StdioClientTransport({
    command: launch.command,
    args: [...launch.args, docsDir],
    stderr: 'ignore',
  });
  const client = new Client({ name: 'agromind-external-mcp-client', version: '1.0.0' });
  try {
    await withTimeout(client.connect(transport), timeoutMs, 'External MCP connect');
  } catch (error) {
    await client.close().catch(() => undefined);
    throw error;
  }
  return client as unknown as ExternalMcpClientLike;
}

export class ExternalMcpService {
  private readonly options: ExternalMcpOptions;
  private clientPromise: Promise<ExternalMcpClientLike> | null = null;
  private toolNames: string[] | null = null;

  constructor(options: ExternalMcpOptions = {}) {
    this.options = options;
  }

  private get env(): Record<string, string | undefined> {
    return this.options.env ?? process.env;
  }

  get enabled(): boolean {
    return this.options.enabled ?? isExternalMcpEnabled(this.env);
  }

  get docsDir(): string {
    const configured = this.options.docsDir ?? this.env.EXTERNAL_MCP_DOCS_DIR?.trim();
    return path.resolve(configured || defaultExternalMcpDocsDir());
  }

  private get timeoutMs(): number {
    return this.options.timeoutMs ?? resolveTimeoutMs(this.env);
  }

  /** Lazily spawn + connect; failures reset so a later call can retry. */
  private getClient(): Promise<ExternalMcpClientLike> {
    if (!this.clientPromise) {
      const factory =
        this.options.clientFactory ??
        ((docsDir: string, timeoutMs: number) => spawnFilesystemClient(docsDir, timeoutMs, this.env));
      this.clientPromise = factory(this.docsDir, this.timeoutMs).catch((error) => {
        this.clientPromise = null;
        this.toolNames = null;
        throw error;
      });
    }
    return this.clientPromise;
  }

  async close(): Promise<void> {
    const pending = this.clientPromise;
    this.clientPromise = null;
    this.toolNames = null;
    if (!pending) return;
    try {
      const client = await pending;
      await client.close();
    } catch {
      // Already failed to connect; nothing to close.
    }
  }

  /** Status + read-only tool list. Honest `available:false` on any failure. */
  async status(): Promise<ExternalMcpStatus> {
    const base: ExternalMcpStatus = {
      enabled: this.enabled,
      available: false,
      server: EXTERNAL_MCP_SERVER_PACKAGE,
      transport: 'stdio',
      docsDir: this.docsDir,
      tools: [],
      error: null,
    };
    if (!this.enabled) return base;
    try {
      const client = await this.getClient();
      const listed = await withTimeout(client.listTools(), this.timeoutMs, 'External MCP listTools');
      const allowed = new Set<string>(EXTERNAL_MCP_READONLY_TOOLS);
      const tools = listed.tools
        .filter((tool) => allowed.has(tool.name))
        .map((tool) => ({ name: tool.name, description: tool.description ?? '' }));
      this.toolNames = tools.map((tool) => tool.name);
      return { ...base, available: true, tools };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn({ err: error }, 'External MCP server unavailable');
      return { ...base, error: message };
    }
  }

  /** Reject any path argument that resolves outside the scoped directory. */
  private assertPathsScoped(args: Record<string, unknown>): void {
    const root = this.docsDir;
    for (const key of ['path', 'source', 'destination']) {
      const value = args[key];
      if (typeof value !== 'string' || !value) continue;
      const resolved = path.resolve(root, value);
      const relative = path.relative(root, resolved);
      if (relative.startsWith('..') || path.isAbsolute(relative)) {
        throw new Error(`Path "${value}" is outside the allowed documents directory`);
      }
      // Symlink escape check when the target exists.
      try {
        const real = fs.realpathSync(resolved);
        const realRoot = fs.realpathSync(root);
        const realRelative = path.relative(realRoot, real);
        if (realRelative.startsWith('..') || path.isAbsolute(realRelative)) {
          throw new Error(`Path "${value}" resolves outside the allowed documents directory`);
        }
      } catch (error) {
        if (error instanceof Error && error.message.includes('outside')) throw error;
        // Non-existent target: the lexical check above already passed;
        // the server will report the missing file honestly.
      }
    }
  }

  /**
   * Call one allowlisted read-only tool. Throws on disabled/unavailable/
   * disallowed tool/out-of-scope path — callers decide how to degrade.
   */
  async callTool(
    name: string,
    args: Record<string, unknown> = {},
  ): Promise<unknown> {
    if (!this.enabled) throw new Error('External MCP is not enabled (EXTERNAL_MCP_ENABLED)');
    if (!(EXTERNAL_MCP_READONLY_TOOLS as readonly string[]).includes(name)) {
      throw new Error(`Tool "${name}" is not in the read-only allowlist`);
    }
    this.assertPathsScoped(args);
    const client = await this.getClient();
    return withTimeout(
      client.callTool({ name, arguments: args }),
      this.timeoutMs,
      `External MCP tool ${name}`,
    );
  }

  /** Extract plain text from an MCP tool result's content blocks. */
  static resultText(result: unknown): string {
    const content = (result as { content?: unknown })?.content;
    if (!Array.isArray(content)) return '';
    return content
      .filter(
        (block): block is { type: string; text: string } =>
          typeof block === 'object' &&
          block !== null &&
          (block as { type?: unknown }).type === 'text' &&
          typeof (block as { text?: unknown }).text === 'string',
      )
      .map((block) => block.text)
      .join('\n');
  }

  /** List the scoped docs directory through the external MCP server. */
  async listDocs(): Promise<string> {
    const result = await this.callTool('list_directory', { path: this.docsDir });
    return ExternalMcpService.resultText(result);
  }

  /** Read one doc (relative path inside the scoped directory) via MCP. */
  async readDoc(relativePath: string): Promise<string> {
    const absolute = path.resolve(this.docsDir, relativePath);
    this.assertPathsScoped({ path: absolute });
    if (!this.toolNames) await this.status();
    const tool = this.toolNames?.includes('read_text_file')
      ? 'read_text_file'
      : this.toolNames?.includes('read_file')
        ? 'read_file'
        : null;
    if (!tool) throw new Error('External MCP server offers no read tool');
    const result = await this.callTool(tool, { path: absolute });
    const isError = (result as { isError?: unknown })?.isError === true;
    const text = ExternalMcpService.resultText(result);
    if (isError) throw new Error(text || `External MCP ${tool} failed`);
    return text;
  }
}

/** Shared singleton used by the agent + status route. */
export const externalMcp = new ExternalMcpService();
