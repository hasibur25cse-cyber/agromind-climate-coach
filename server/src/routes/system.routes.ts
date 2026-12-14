import { Router, Request, Response } from 'express';
import { buildAiStatus } from '../services/aiStatus.js';
import { buildCapabilities, buildOpenApi } from '../services/capabilities.js';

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
