#!/usr/bin/env node
/**
 * stdio entry point for the AgroMind MCP server — for local MCP hosts
 * such as Claude Desktop and Cursor (see README.md in this folder for
 * copy-paste config JSON).
 *
 *   npm run mcp:stdio --workspace=server          (from the repo root, tsx)
 *   node server/dist/src/mcp/stdio.js             (after npm run build)
 *
 * Needs NO environment variables and NO database: the tools wrap the
 * in-repo datasets/services directly (weather_forecast calls the free
 * Open-Meteo API). stdout is the JSON-RPC channel, so all logging is
 * silenced / sent to stderr.
 */

// The forecast service logs through pino (stdout by default), which would
// corrupt the JSON-RPC stream. Silence it BEFORE importing the tool chain.
process.env.LOG_LEVEL = process.env.LOG_LEVEL ?? 'silent';

const { StdioServerTransport } = await import('@modelcontextprotocol/sdk/server/stdio.js');
const { createAgroMindMcpServer } = await import('./server.js');

const server = createAgroMindMcpServer();
const transport = new StdioServerTransport();
await server.connect(transport);
console.error('AgroMind MCP server running on stdio');
