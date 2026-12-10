import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AuditLog } from '../models/AuditLog.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { advisorRateLimiter } from '../middleware/rateLimiter.js';
import { askAdvisor } from '../services/advisorQa.js';

const router = Router();

const askSchema = z.object({
  question: z.string().trim().min(3).max(500),
  language: z.enum(['bn', 'en']).default('bn'),
  cropKey: z.string().trim().max(40).optional(),
  farmId: z.string().trim().max(40).optional(),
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
      const result = await askAdvisor({ ...body, farmerId: req.user!.id });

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
          grounded: result.grounded,
          escalated: result.escalated,
          sourceChunkIds: result.sources.map((source) => source.chunkId),
          dataGaps: result.dataGaps,
        },
      });

      res.status(200).json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  },
);

export const advisorRoutes = router;
