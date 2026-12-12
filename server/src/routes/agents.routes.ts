import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AuditLog } from '../models/AuditLog.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { advisorRateLimiter } from '../middleware/rateLimiter.js';

/**
 * Agent-framework endpoints (Track 3, 2026-12-12):
 *   POST /api/agents/market-analyst — Mastra agent (agents/marketAnalyst.ts)
 *   POST /api/agents/adk-advisor    — Google ADK agent (agents/adkAdvisor.ts)
 *
 * Same pattern as /api/advisor/ask: authentication + advisor rate limit +
 * zod validation + audit log. The framework modules are dynamically
 * imported inside the handlers so server boot (and every other route)
 * never loads Mastra/ADK. With no LLM key configured both endpoints return
 * their honest structured fallback (mode: 'fallback_no_llm') built from
 * the same verified market/yield/weather data — the site works with zero
 * new environment variables.
 */

const router = Router();

const agentQuestionSchema = z.object({
  question: z.string().trim().min(3).max(500),
  language: z.enum(['bn', 'en']).default('bn'),
  cropKey: z.string().trim().max(40).optional(),
  district: z.string().trim().max(60).optional(),
});

type AgentQuestion = z.infer<typeof agentQuestionSchema>;

router.post(
  '/market-analyst',
  authenticate,
  advisorRateLimiter,
  validate({ body: agentQuestionSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = req.body as AgentQuestion;
      const { runMarketAnalyst } = await import('../agents/marketAnalyst.js');
      const result = await runMarketAnalyst(body);
      await AuditLog.create({
        actor: req.user!.id,
        action: 'market_analyst_question',
        entity: 'agent',
        meta: {
          framework: 'mastra',
          mode: result.mode,
          language: body.language,
          cropKey: result.cropKey,
          district: result.district,
          questionLength: body.question.length,
        },
      });
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  '/adk-advisor',
  authenticate,
  advisorRateLimiter,
  validate({ body: agentQuestionSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = req.body as AgentQuestion;
      const { runAdkAdvisor } = await import('../agents/adkAdvisor.js');
      const result = await runAdkAdvisor({ ...body, userId: req.user!.id });
      await AuditLog.create({
        actor: req.user!.id,
        action: 'adk_advisor_question',
        entity: 'agent',
        meta: {
          framework: 'google_adk',
          mode: result.mode,
          language: body.language,
          cropKey: result.cropKey,
          district: result.district,
          questionLength: body.question.length,
        },
      });
      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  },
);

export const agentsRoutes = router;
