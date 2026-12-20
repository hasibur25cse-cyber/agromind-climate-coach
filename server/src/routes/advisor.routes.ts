import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AuditLog } from '../models/AuditLog.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { advisorRateLimiter, clientReportRateLimiter } from '../middleware/rateLimiter.js';
import { AssistantFeedback } from '../models/AssistantFeedback.js';
import { askAdvisor } from '../services/advisorQa.js';

const router = Router();

const askSchema = z.object({
  question: z.string().trim().min(1).max(4000),
  language: z.enum(['bn', 'en']).default('bn'),
  cropKey: z.string().trim().max(40).optional(),
  farmId: z.string().trim().max(40).optional(),
  // Bangla voice questions arrive as a browser speech-recognition
  // transcript (Web Speech API, bn-BD) and are answered exactly like a
  // typed question. No audio is uploaded or stored — only this label
  // records how the text was produced. See docs/formats.md (Audio).
  inputSource: z.enum(['typed', 'voice_transcript']).default('typed'),
  // Recent conversation turns (additive, optional). The server keeps a
  // sliding window (ADVISOR_HISTORY_TURNS, default 6) and honestly
  // labels omitted older turns; history is context, never a source.
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().trim().min(1).max(16000), // assistant answers can be long; server trims to window
      }),
    )
    .max(20)
    .optional(),
});

// POST /api/advisor/ask
router.post(
  '/ask',
  authenticate,
  advisorRateLimiter,
  validate({ body: askSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = req.body as z.infer<typeof askSchema>;
      const { inputSource, ...question } = body;
      // Officer/admin accounts get the officer-suited assistant (district
      // insights + advisory drafting) through the same grounded pipeline;
      // the audience is derived from the authenticated role, never from
      // the request body.
      const isOfficer = req.user!.role === 'officer' || req.user!.role === 'admin';
      const result = await askAdvisor({
        ...question,
        farmerId: req.user!.id,
        audience: isOfficer ? 'officer' : 'farmer',
        officerDistrict: isOfficer ? (req.user!.district ?? undefined) : undefined,
      });

      await AuditLog.create({
        actor: req.user!.id,
        action: 'advisor_question',
        entity: 'advisor',
        meta: {
          language: body.language,
          cropKey: body.cropKey,
          farmId: body.farmId,
          intent: result.intent,
          questionLength: body.question.length,
          inputSource,
          grounded: result.grounded,
          escalated: result.escalated,
          sourceChunkIds: result.sources.map((source) => source.chunkId),
          dataGaps: result.dataGaps,
          // Token-optimization / RAG audit: model, routing, cache,
          // retrieval mode, HyDE, history window (no question text).
          advisorMeta: result.meta ?? null,
        },
      });

      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  },
);

const feedbackSchema = z.object({
  rating: z.enum(['up', 'down']),
  question: z.string().trim().max(1000).default(''),
  answerExcerpt: z.string().trim().max(2000).default(''),
});

// POST /api/advisor/feedback — 👍/👎 on an assistant answer.
// (Advice-record follow-up feedback stays at /api/advice/:id/feedback.)
router.post(
  '/feedback',
  authenticate,
  clientReportRateLimiter,
  validate({ body: feedbackSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = req.body as z.infer<typeof feedbackSchema>;
      const feedback = await AssistantFeedback.create({
        user: req.user!.id,
        rating: body.rating,
        question: body.question,
        answerExcerpt: body.answerExcerpt,
      });
      res.status(201).json({ success: true, data: { id: feedback.id, rating: feedback.rating } });
    } catch (error) {
      next(error);
    }
  },
);

export const advisorRoutes = router;
