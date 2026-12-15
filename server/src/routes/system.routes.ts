import { Router, Request, Response, NextFunction } from 'express';
import { buildAiStatus } from '../services/aiStatus.js';
import { buildCapabilities, buildOpenApi } from '../services/capabilities.js';
import { buildDataQuality, buildFeatureFlags, renderPrometheusMetrics } from '../services/observability.js';
import { executeGraphql } from '../services/graphqlGateway.js';
import { getAiDiagnostics } from '../services/llm.js';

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
// GET /api/system/ai-diagnostics — last AI failures (model/status only, no secrets)
router.get('/ai-diagnostics', (_req: Request, res: Response): void => { res.status(200).json(getAiDiagnostics()); });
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
router.post(
  '/graphql',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const query = typeof req.body?.query === 'string' ? req.body.query : '';
      if (!query) {
        res.status(400).json({ errors: [{ message: 'query required' }] });
        return;
      }
      if (query.length > 10_000) {
        res.status(400).json({ errors: [{ message: 'query too large' }] });
        return;
      }
      const variables = req.body?.variables;
      if (
        variables !== undefined &&
        (typeof variables !== 'object' || variables === null || Array.isArray(variables))
      ) {
        res.status(400).json({ errors: [{ message: 'variables must be an object' }] });
        return;
      }
      const operationName =
        typeof req.body?.operationName === 'string' ? req.body.operationName : undefined;
      const result = await executeGraphql(query, variables, operationName);
      res.status(result.errors ? 400 : 200).json(result);
    } catch (error) {
      // Express 4 does not catch async rejections; route them to the
      // central error handler instead of hanging the request.
      next(error);
    }
  },
);
