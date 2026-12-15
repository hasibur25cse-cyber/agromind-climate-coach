import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AuditLog } from '../models/AuditLog.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { advisorRateLimiter } from '../middleware/rateLimiter.js';
import { roleGuard } from '../middleware/roleGuard.js';
import { AppError } from '../middleware/AppError.js';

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
  question: z.string().trim().min(3).max(4000),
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

/**
 * External MCP consumption (Round 3 track C, env-gated by
 * EXTERNAL_MCP_ENABLED): the server consumes the official
 * @modelcontextprotocol/server-filesystem over stdio, read-only and
 * scoped to the docs directory (agents/externalMcp.ts, docs/mcp-used.md).
 *   GET  /api/agents/external-mcp/status   honest enabled/available/tools
 *   POST /api/agents/external-mcp/read-doc { relativePath } (officer/admin)
 * With the env unset, status reports enabled:false and read-doc is 503 —
 * nothing is spawned.
 */
router.get(
  '/external-mcp/status',
  authenticate,
  async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { externalMcp } = await import('../agents/externalMcp.js');
      res.status(200).json({ success: true, data: await externalMcp.status() });
    } catch (error) {
      next(error);
    }
  },
);

const readDocSchema = z.object({
  relativePath: z.string().trim().min(1).max(300),
});

router.post(
  '/external-mcp/read-doc',
  authenticate,
  roleGuard('officer', 'admin'),
  advisorRateLimiter,
  validate({ body: readDocSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { externalMcp, EXTERNAL_MCP_SERVER_PACKAGE } =
        await import('../agents/externalMcp.js');
      if (!externalMcp.enabled) {
        throw new AppError(
          'External MCP is not enabled on this server (set EXTERNAL_MCP_ENABLED=true).',
          503,
          'EXTERNAL_MCP_NOT_ENABLED',
        );
      }
      const { relativePath } = req.body as z.infer<typeof readDocSchema>;
      const text = await externalMcp.readDoc(relativePath);
      res.status(200).json({
        success: true,
        data: { relativePath, server: EXTERNAL_MCP_SERVER_PACKAGE, transport: 'stdio', text },
      });
    } catch (error) {
      next(error);
    }
  },
);

/**
 * Extra external MCP consumption (env-gated by EXTERNAL_MCP_EXTRA_ENABLED):
 * fetch (mcp-server-fetch via uvx) + sequential-thinking
 * (@modelcontextprotocol/server-sequential-thinking via npx), spawned over
 * stdio by agents/externalMcpExtra.ts. Off by default; 503 when disabled.
 *   GET  /api/agents/external-mcp/extra/status
 *   POST /api/agents/external-mcp/extra/fetch { url }          (officer/admin)
 *   POST /api/agents/external-mcp/extra/think { thought, ... } (officer/admin)
 */
router.get(
  '/external-mcp/extra/status',
  authenticate,
  async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { extraExternalMcpStatus } = await import('../agents/externalMcpExtra.js');
      res.status(200).json({ success: true, data: await extraExternalMcpStatus() });
    } catch (error) {
      next(error);
    }
  },
);

const extraFetchSchema = z.object({
  url: z.string().trim().min(1).max(2000),
  maxLength: z.number().int().min(100).max(50000).optional(),
});

const extraThinkSchema = z.object({
  thought: z.string().trim().min(1).max(4000),
  thoughtNumber: z.number().int().min(1).max(100).default(1),
  totalThoughts: z.number().int().min(1).max(100).default(1),
  nextThoughtNeeded: z.boolean().default(false),
});

async function requireExtraEnabled(): Promise<typeof import('../agents/externalMcpExtra.js')> {
  const mod = await import('../agents/externalMcpExtra.js');
  if (!mod.isExtraExternalMcpEnabled()) {
    throw new AppError(
      'Extra external MCP is not enabled on this server (set EXTERNAL_MCP_EXTRA_ENABLED=true).',
      503,
      'EXTERNAL_MCP_EXTRA_NOT_ENABLED',
    );
  }
  return mod;
}

router.post(
  '/external-mcp/extra/fetch',
  authenticate,
  roleGuard('officer', 'admin'),
  advisorRateLimiter,
  validate({ body: extraFetchSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { callExtraExternalMcpTool } = await requireExtraEnabled();
      const body = req.body as z.infer<typeof extraFetchSchema>;
      const result = await callExtraExternalMcpTool('fetch', 'fetch', { ...body });
      res.status(200).json({ success: true, data: { server: 'fetch', result } });
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  '/external-mcp/extra/think',
  authenticate,
  roleGuard('officer', 'admin'),
  advisorRateLimiter,
  validate({ body: extraThinkSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { callExtraExternalMcpTool } = await requireExtraEnabled();
      const body = req.body as z.infer<typeof extraThinkSchema>;
      const result = await callExtraExternalMcpTool(
        'sequential-thinking',
        'sequentialthinking',
        { ...body },
      );
      res.status(200).json({ success: true, data: { server: 'sequential-thinking', result } });
    } catch (error) {
      next(error);
    }
  },
);

export const agentsRoutes = router;
