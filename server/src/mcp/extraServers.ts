/**
 * Additional AgroMind MCP servers (read-only, same verified data):
 *  - agromind-market-mcp  POST /mcp-market  + stdio (marketStdio.ts)
 *  - agromind-officer-mcp POST /mcp-officer + stdio (officerStdio.ts)
 * Split by audience so market agents and officer tools can connect to a
 * narrow, purpose-built server instead of the full agriculture server.
 */
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  cropRecommendationsTool, marketPricesTool, pestRisksTool,
  weatherForecastTool, yieldEstimateTool, McpToolError, type McpToolDeps,
} from './tools.js';
import { getPriceHistory } from '../data/marketHistory.js';
import { BANGLADESH_DISTRICTS, OFFICIAL_DATA_SOURCE } from '../data/districts.js';
import { mcpRateLimiter } from './http.js';
import { logger } from '../config/logger.js';

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true } as const;
const json = (p: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(p, null, 2) }] });
const err = (e: unknown) => ({
  content: [{ type: 'text' as const, text: e instanceof McpToolError ? e.message : 'Tool failed. Try again later.' }],
  isError: true,
});
const wrap = <T>(fn: (i: T) => unknown) => async (i: T) => { try { return json(await fn(i)); } catch (e) { return err(e); } };

export function priceHistoryTool(input: { crop: string }) {
  const points = getPriceHistory(input.crop.trim().toLowerCase());
  return {
    crop: input.crop, points,
    limits: 'Dated DAM/TCB government-board snapshot history, NOT live prices. Empty means no published board price history for this crop.',
  };
}

export function districtDirectoryTool(input: { district?: string }): { source: string; count?: number; matched?: boolean; districts: Array<Record<string, unknown> & { upazilas?: unknown[] }> } {
  const all = BANGLADESH_DISTRICTS.map((d) => ({
    division: d.division, district: d.district, districtBn: d.districtBn,
    coordinates: d.coordinates, upazilaCount: d.upazilas.length,
    upazilas: d.upazilas,
  }));
  if (!input.district) return { source: OFFICIAL_DATA_SOURCE, count: all.length, districts: all.map(({ upazilas, ...rest }) => rest) };
  const q = input.district.trim().toLowerCase();
  const found = all.filter((d) => d.district.toLowerCase() === q || d.districtBn === input.district?.trim());
  return { source: OFFICIAL_DATA_SOURCE, matched: found.length > 0, districts: found };
}

export function createMarketMcpServer(): McpServer {
  const s = new McpServer({ name: 'agromind-market-mcp', version: '1.0.0' },
    { instructions: 'Read-only Bangladesh crop market data: dated DAM/TCB board prices (not live), price history, BBS yield estimates. Always pass on source/date labels.' });
  s.registerTool('market_prices', { title: 'Crop market prices (dated snapshot)', description: 'Dated DAM/TCB government-board snapshot prices, NOT live. Omit crop to list all.', inputSchema: { crop: z.string().optional() }, annotations: { ...READ_ONLY, openWorldHint: false } }, wrap(marketPricesTool));
  s.registerTool('price_history', { title: 'Dated price history for a crop', description: 'Historical dated board-price points for a crop key, oldest first. Not live.', inputSchema: { crop: z.string().min(1) }, annotations: { ...READ_ONLY, openWorldHint: false } }, wrap(priceHistoryTool));
  s.registerTool('yield_estimate', { title: 'BBS yield estimate', description: 'BBS Yearbook average yield estimate with band; estimate, not forecast.', inputSchema: { crop: z.string().min(1), acres: z.number().positive().max(100000).optional(), variant: z.string().optional() }, annotations: { ...READ_ONLY, openWorldHint: false } }, wrap(yieldEstimateTool));
  return s;
}

export function createOfficerMcpServer(deps: McpToolDeps = {}): McpServer {
  const s = new McpServer({ name: 'agromind-officer-mcp', version: '1.0.0' },
    { instructions: 'Read-only officer support data for Bangladesh agriculture: district directory (64 districts/upazilas), district crop recommendations, pest awareness (no pesticide doses), 7-day forecast.' });
  s.registerTool('district_directory', { title: 'Bangladesh district directory', description: '64 districts with division, Bangla name, centroid and upazilas. Omit district to list all.', inputSchema: { district: z.string().optional() }, annotations: { ...READ_ONLY, openWorldHint: false } }, wrap(districtDirectoryTool));
  s.registerTool('crop_recommendations', { title: 'Crop recommendations by district/season', description: 'SPAS-Dataset-BD district+season lookup with provenance and limits.', inputSchema: { district: z.string().min(1), season: z.enum(['kharif1', 'kharif2', 'rabi']).optional() }, annotations: { ...READ_ONLY, openWorldHint: false } }, wrap(cropRecommendationsTool));
  s.registerTool('pest_risks', { title: 'Pest/disease awareness for a crop', description: 'Awareness profiles only, no pesticide names or doses.', inputSchema: { crop: z.string().min(1) }, annotations: { ...READ_ONLY, openWorldHint: false } }, wrap(pestRisksTool));
  s.registerTool('weather_forecast', { title: '7-day district forecast (Open-Meteo)', description: 'Model forecast, verbatim values, honest error if upstream unreachable.', inputSchema: { district: z.string().min(1) }, annotations: { ...READ_ONLY, openWorldHint: true } },
    wrap((i: { district: string }) => weatherForecastTool(i, deps)));
  return s;
}

function httpRouter(factory: () => McpServer): Router {
  const router = Router();
  router.post('/', mcpRateLimiter, async (req: Request, res: Response): Promise<void> => {
    const server = factory();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => { void transport.close(); void server.close(); });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (e) {
      logger.error({ err: e }, 'Extra MCP HTTP request failed');
      if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
    }
  });
  const na = (_req: Request, res: Response) => res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Stateless endpoint: POST only.' }, id: null });
  router.get('/', na); router.delete('/', na);
  return router;
}

export const marketMcpHttpRoutes = httpRouter(createMarketMcpServer);
export const officerMcpHttpRoutes = httpRouter(() => createOfficerMcpServer());
