#!/usr/bin/env node
/** stdio entry: agromind-market-mcp (Claude Desktop / Cursor). */
process.env.LOG_LEVEL = process.env.LOG_LEVEL ?? 'silent';
const { StdioServerTransport } = await import('@modelcontextprotocol/sdk/server/stdio.js');
const { createMarketMcpServer } = await import('./extraServers.js');
await createMarketMcpServer().connect(new StdioServerTransport());
console.error('agromind-market-mcp running on stdio');
