/**
 * AgroMind MCP server factory (official @modelcontextprotocol/sdk).
 *
 * One factory, two transports:
 *   - Streamable HTTP at POST /mcp (src/mcp/http.ts, mounted in app.ts)
 *   - stdio for local MCP hosts (src/mcp/stdio.ts — Claude Desktop, Cursor)
 *
 * All tools are read-only wrappers over existing AgroMind services/data
 * (see tools.ts). No new environment variables are required.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { registerAgroMindTools, type McpToolDeps } from './tools.js';

export const MCP_SERVER_NAME = 'agromind-climate-coach';
export const MCP_SERVER_VERSION = '1.0.0';

export function createAgroMindMcpServer(deps: McpToolDeps = {}): McpServer {
  const server = new McpServer(
    { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
    {
      instructions:
        'Read-only Bangladesh agriculture data from AgroMind Climate Coach: ' +
        'crop recommendations (SPAS-Dataset-BD district+season lookup), ' +
        'market prices (DATED DAM/TCB government-board snapshot, not live), ' +
        '7-day district weather forecast (Open-Meteo), pest/disease ' +
        'awareness profiles (no pesticide doses), and BBS average-yield ' +
        'estimates. Always pass on the source/date/limit labels returned ' +
        'by the tools — especially that market prices are a dated snapshot.',
    },
  );
  registerAgroMindTools(server, deps);
  return server;
}
