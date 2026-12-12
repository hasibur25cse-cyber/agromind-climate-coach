/**
 * External MCP smoke test (Round 3, track C).
 *
 *   npm run mcp:external-smoke --workspace=server
 *
 * Explicitly enables the external-MCP path for this process only, then
 * spawns the official @modelcontextprotocol/server-filesystem over
 * stdio (scoped to the repo docs/ directory), lists its read-only
 * tools, lists the docs directory and reads AGENT_FRAMEWORKS.md —
 * all through real MCP tool calls. Prints a JSON summary and exits
 * non-zero if the external server did not genuinely answer.
 */
process.env.EXTERNAL_MCP_ENABLED = process.env.EXTERNAL_MCP_ENABLED || 'true';

const { externalMcp } = await import('../agents/externalMcp.js');

try {
  const status = await externalMcp.status();
  console.log(JSON.stringify({ status }, null, 2));
  if (!status.available) {
    console.error('External MCP server did not answer; see status.error above.');
    process.exitCode = 1;
  } else {
    const listing = await externalMcp.listDocs();
    const doc = await externalMcp.readDoc('AGENT_FRAMEWORKS.md');
    console.log(
      JSON.stringify(
        {
          listDocsChars: listing.length,
          listDocsPreview: listing.slice(0, 300),
          readDoc: 'AGENT_FRAMEWORKS.md',
          readDocChars: doc.length,
          readDocPreview: doc.slice(0, 200),
        },
        null,
        2,
      ),
    );
    if (!listing || !doc) process.exitCode = 1;
  }
} finally {
  await externalMcp.close();
}
