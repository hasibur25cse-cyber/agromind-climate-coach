import { Router, Request, Response } from 'express';
import { buildAiStatus } from '../services/aiStatus.js';
import { buildCapabilities, buildOpenApi } from '../services/capabilities.js';
import { buildDataQuality, buildFeatureFlags, renderPrometheusMetrics } from '../services/observability.js';
import { executeGraphql } from '../services/graphqlGateway.js';

const router = Router();

// GET /api/system/ai-status
// Public, read-only AI system status (same pattern as GET /api/health):
// which LLM provider / advisor engine / RAG / cache / storage modes are
// actually configured right now, derived from env + dependency detection.
// Contains no secrets — only booleans and mode names, never env values
// such as DATABASE_URL, REDIS_URL, B2 keys or OLLAMA_BASE_URL.
router.get('/ai-status', (_req: Request, res: Response): void => {
  res.status(200).json(buildAiStatus());
});

export const systemRoutes = router;

// GET /api/system/capabilities — honest registry of implemented AI/tech.
router.get('/capabilities', (_req: Request, res: Response): void => {
  res.status(200).json(buildCapabilities());
});
// GET /api/system/openapi.json — OpenAPI 3.1 description of core endpoints.
router.get('/openapi.json', (_req: Request, res: Response): void => {
  res.status(200).json(buildOpenApi());
});

// GET /api/system/metrics — Prometheus text exposition format.
router.get('/metrics', (_req: Request, res: Response): void => {
  res.status(200).type('text/plain; version=0.0.4').send(renderPrometheusMetrics());
});
// GET /api/system/feature-flags — boolean flags only, never env values.
router.get('/feature-flags', (_req: Request, res: Response): void => {
  res.status(200).json(buildFeatureFlags());
});
// GET /api/system/data-quality — data-quality checks + RAG eval summary.
router.get('/data-quality', (_req: Request, res: Response): void => {
  res.status(200).json(buildDataQuality());
});
// POST /api/system/graphql — read-only GraphQL gateway (no mutations).
router.post('/graphql', async (req: Request, res: Response): Promise<void> => {
  const query = typeof req.body?.query === 'string' ? req.body.query : '';
  if (!query) { res.status(400).json({ errors: [{ message: 'query required' }] }); return; }
  const result = await executeGraphql(query, req.body?.variables);
  res.status(result.errors ? 400 : 200).json(result);
});
