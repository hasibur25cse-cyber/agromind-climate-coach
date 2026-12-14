/**
 * Additional external MCP consumption (env-gated, off by default):
 *  - fetch (@modelcontextprotocol/server-fetch via uvx mcp-server-fetch):
 *    read-only web fetch for verifying public agriculture pages.
 *  - sequential-thinking (@modelcontextprotocol/server-sequential-thinking):
 *    structured reasoning tool for the advisor pipeline.
 * Nothing spawns unless EXTERNAL_MCP_EXTRA_ENABLED is truthy. Allowlisted
 * tools only; failures return honest available:false. See docs/mcp-used.md.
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
  const servers = [];
  for (const s of EXTRA_EXTERNAL_MCP_SERVERS) {
    if (!enabled || !opts.clientFactory) {
      servers.push({ id: s.id, package: s.package, transport: 'stdio', enabled, available: false, tools: [] as string[], error: enabled ? 'client factory not configured in this context' : null });
      continue;
    }
    try {
      const client = await opts.clientFactory(s.id);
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
