/**
 * Streamable HTTP transport for the AgroMind MCP server, mounted at /mcp
 * in app.ts (stateless mode).
 *
 * Stateless: a fresh McpServer + transport is created per POST request
 * and closed when the response finishes, so no session state is kept
 * and the endpoint works behind any load balancer / on Render free tier.
 * GET (server-initiated SSE stream) and DELETE (session termination)
 * are not offered in stateless mode and answer 405 with a JSON-RPC error.
 *
 * Auth: none, deliberately — every tool is read-only and serves the same
 * public data as the unauthenticated /api/market, /api/pests, /api/yield
 * and /api/weather/forecast endpoints. The one user-created dataset,
 * marketplace_listings, exposes only admin-approved listings with phone
 * numbers and owner identities stripped. Abuse is bounded by a dedicated
 * per-IP rate limiter. If a future tool ever exposes private user/farm
 * data, it must NOT be added here without authentication.
 */
import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createAgroMindMcpServer } from './server.js';
import { logger } from '../config/logger.js';

const isTest = process.env.NODE_ENV === 'test';

export const mcpRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 10000 : 120,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => isTest,
  message: {
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Rate limit exceeded. Please slow down your requests.' },
    id: null,
  },
});

const router = Router();

router.post('/', mcpRateLimiter, async (req: Request, res: Response): Promise<void> => {
  const server = createAgroMindMcpServer();
  const transport = new StreamableHTTPServerTransport({
    // Stateless mode: no session IDs, no server-side session state.
    sessionIdGenerator: undefined,
    // Answer with plain JSON instead of an SSE stream — every tool here
    // is a single request/response, so streaming buys nothing.
    enableJsonResponse: true,
  });
  res.on('close', () => {
    void transport.close();
    void server.close();
  });
  try {
    await server.connect(transport);
    // req.body is already parsed by the express.json() middleware in app.ts.
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    logger.error({ err: error }, 'MCP Streamable HTTP request failed');
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: 'Internal server error' },
        id: null,
      });
    }
  }
});

function methodNotAllowed(_req: Request, res: Response): void {
  res.status(405).json({
    jsonrpc: '2.0',
    error: {
      code: -32000,
      message:
        'Method not allowed: this MCP endpoint is stateless and only ' +
        'accepts POST (no SSE stream, no sessions to terminate).',
    },
    id: null,
  });
}

router.get('/', methodNotAllowed);
router.delete('/', methodNotAllowed);

export const mcpHttpRoutes = router;
