/**
 * Additional external MCP consumption (env-gated, off by default):
 *  - fetch (@modelcontextprotocol/server-fetch via uvx mcp-server-fetch):
 *    read-only web fetch for verifying public agriculture pages.
 *  - sequential-thinking (@modelcontextprotocol/server-sequential-thinking):
 *    structured reasoning tool for the advisor pipeline.
 * Nothing spawns unless EXTERNAL_MCP_EXTRA_ENABLED is truthy. Allowlisted
 * tools only; failures return honest available:false. See docs/mcp-used.md.
 *
 * Genuinely wired (not dead code): routes/agents.routes.ts exposes
 *   GET  /api/agents/external-mcp/extra/status
 *   POST /api/agents/external-mcp/extra/fetch  { url }   (officer/admin)
 *   POST /api/agents/external-mcp/extra/think  { thought, ... } (officer/admin)
 * which spawn the real servers below over stdio via the MCP SDK client.
 * Note the spawn commands (uvx / npx -y) may download the server package
 * on first use, so this stays off by default and officer/admin-only.
 */
export const EXTRA_EXTERNAL_MCP_SERVERS = [
  {
    id: 'fetch',
    package: 'mcp-server-fetch (official MCP reference server, via uvx)',
    command: 'uvx',
    args: ['mcp-server-fetch'],
    allowedTools: ['fetch'],
  },
  {
    id: 'sequential-thinking',
    package: '@modelcontextprotocol/server-sequential-thinking',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-sequential-thinking'],
    allowedTools: ['sequentialthinking'],
  },
] as const;

export function isExtraExternalMcpEnabled(
  source: Record<string, string | undefined> = process.env,
): boolean {
  const v = source.EXTERNAL_MCP_EXTRA_ENABLED?.trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'yes' || v === 'on';
}

export interface ExtraMcpClientLike {
  listTools(): Promise<{ tools: Array<{ name: string; description?: string }> }>;
  callTool(p: { name: string; arguments?: Record<string, unknown> }): Promise<unknown>;
  close(): Promise<void>;
}

export async function extraExternalMcpStatus(opts: {
  enabled?: boolean;
  clientFactory?: (serverId: string) => Promise<ExtraMcpClientLike>;
} = {}) {
  const enabled = opts.enabled ?? isExtraExternalMcpEnabled();
  const clientFactory = opts.clientFactory ?? (enabled ? spawnExtraClient : undefined);
  const servers = [];
  for (const s of EXTRA_EXTERNAL_MCP_SERVERS) {
    if (!enabled || !clientFactory) {
      servers.push({ id: s.id, package: s.package, transport: 'stdio', enabled, available: false, tools: [] as string[], error: enabled ? 'client factory not configured in this context' : null });
      continue;
    }
    try {
      const client = await clientFactory(s.id);
      const listed = await client.listTools();
      const tools = listed.tools.map((t) => t.name).filter((n) => (s.allowedTools as readonly string[]).includes(n));
      await client.close();
      servers.push({ id: s.id, package: s.package, transport: 'stdio', enabled, available: true, tools, error: null });
    } catch (e) {
      servers.push({ id: s.id, package: s.package, transport: 'stdio', enabled, available: false, tools: [] as string[], error: e instanceof Error ? e.message : 'unavailable' });
    }
  }
  return { enabled, servers };
}

function resolveExtraTimeoutMs(
  source: Record<string, string | undefined> = process.env,
): number {
  const parsed = Number(source.EXTERNAL_MCP_EXTRA_TIMEOUT_MS);
  if (!Number.isFinite(parsed) || parsed <= 0) return 30_000;
  return Math.min(60_000, Math.max(1_000, Math.floor(parsed)));
}

function withExtraTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${timeoutMs}ms`)),
      timeoutMs,
    );
    timer.unref?.();
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

/**
 * Real client factory: spawn the allowlisted external server over stdio
 * with the official MCP SDK client. Lazy — only called when the feature
 * is enabled and a status/fetch/think request actually arrives.
 */
export async function spawnExtraClient(serverId: string): Promise<ExtraMcpClientLike> {
  const server = EXTRA_EXTERNAL_MCP_SERVERS.find((s) => s.id === serverId);
  if (!server) throw new Error(`Unknown extra external MCP server "${serverId}"`);
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StdioClientTransport } = await import('@modelcontextprotocol/sdk/client/stdio.js');
  const transport = new StdioClientTransport({
    command: server.command,
    args: [...server.args],
    stderr: 'ignore',
  });
  const client = new Client({ name: 'agromind-external-mcp-extra-client', version: '1.0.0' });
  try {
    await withExtraTimeout(
      client.connect(transport),
      resolveExtraTimeoutMs(),
      `External MCP (${serverId}) connect`,
    );
  } catch (error) {
    await client.close().catch(() => undefined);
    throw error;
  }
  return client as unknown as ExtraMcpClientLike;
}

/** SSRF guard for the fetch tool: public HTTPS URLs only. */
export function assertPublicHttpsUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('url must be a valid absolute URL');
  }
  if (url.protocol !== 'https:') throw new Error('Only https:// URLs may be fetched');
  if (url.username || url.password) throw new Error('URLs with embedded credentials may not be fetched');
  // Strip a trailing dot: "localhost." resolves like "localhost".
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const blocked =
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    !host.includes('.') || // single-label intranet name (https://metadata/)
    /^(0x[0-9a-f]+|\d+)$/i.test(host) || // integer/hex IP form
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || // literal IPv4 (incl. private ranges)
    host.includes(':'); // literal IPv6
  if (blocked) throw new Error('Refusing to fetch a local/private address');
  return url.toString();
}

/**
 * Call one allowlisted tool on one extra external server. Throws when
 * disabled, when the tool is not allowlisted, or when the fetch URL is
 * not a public HTTPS URL — callers surface that honestly.
 */
export async function callExtraExternalMcpTool(
  serverId: string,
  toolName: string,
  args: Record<string, unknown> = {},
  opts: {
    enabled?: boolean;
    clientFactory?: (serverId: string) => Promise<ExtraMcpClientLike>;
  } = {},
): Promise<unknown> {
  const enabled = opts.enabled ?? isExtraExternalMcpEnabled();
  if (!enabled) {
    throw new Error('Extra external MCP is not enabled (EXTERNAL_MCP_EXTRA_ENABLED)');
  }
  const server = EXTRA_EXTERNAL_MCP_SERVERS.find((s) => s.id === serverId);
  if (!server) throw new Error(`Unknown extra external MCP server "${serverId}"`);
  if (!(server.allowedTools as readonly string[]).includes(toolName)) {
    throw new Error(`Tool "${toolName}" is not in the allowlist for "${serverId}"`);
  }
  const finalArgs =
    serverId === 'fetch' && toolName === 'fetch'
      ? { ...args, url: assertPublicHttpsUrl(String(args.url ?? '')) }
      : args;
  const factory = opts.clientFactory ?? spawnExtraClient;
  const client = await factory(serverId);
  try {
    return await withExtraTimeout(
      client.callTool({ name: toolName, arguments: finalArgs }),
      resolveExtraTimeoutMs(),
      `External MCP (${serverId}) tool ${toolName}`,
    );
  } finally {
    await client.close().catch(() => undefined);
  }
}
