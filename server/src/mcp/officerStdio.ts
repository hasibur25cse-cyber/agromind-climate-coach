#!/usr/bin/env node
/** stdio entry: agromind-officer-mcp (Claude Desktop / Cursor). */
process.env.LOG_LEVEL = process.env.LOG_LEVEL ?? 'silent';
const { StdioServerTransport } = await import('@modelcontextprotocol/sdk/server/stdio.js');
const { createOfficerMcpServer } = await import('./extraServers.js');
await createOfficerMcpServer().connect(new StdioServerTransport());
console.error('agromind-officer-mcp running on stdio');
