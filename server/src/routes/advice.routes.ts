import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.js';
import { roleGuard } from '../middleware/roleGuard.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { getAccessibleFarm } from '../services/farmAccess.js';
import { generateAdvice, listAdvice, submitFeedback } from '../services/advisor.js';

const router = Router();

const generateSchema = z.object({
  language: z.enum(['bn', 'en']).default('bn'),
});

const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const feedbackSchema = z.object({
  followed: z.enum(['yes', 'no', 'partly']),
  note: z.string().trim().max(1000).optional(),
});

// POST /api/farms/:id/advice
router.post(
  '/farms/:id/advice',
  authenticate,
  validateObjectId('id'),
  validate({ body: generateSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.id);
      const { language } = req.body as z.infer<typeof generateSchema>;

      const advice = await generateAdvice({
        farm,
        language,
        actorId: req.user!.id,
      });

      res.status(201).json({
        success: true,
        data: advice,
      });
    } catch (error) {
      next(error);
    }
  },
);

// GET /api/farms/:id/advice
router.get(
  '/farms/:id/advice',
  authenticate,
  validateObjectId('id'),
  validate({ query: listSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.id);
      const { page, limit } = req.query as unknown as z.infer<typeof listSchema>;

      const { items, total } = await listAdvice({
        farm,
        farmerId: req.user!.id,
        page,
        limit,
      });

      res.status(200).json({
        success: true,
        data: items,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
          hasMore: (page - 1) * limit + items.length < total,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/advice/:id/feedback
router.post(
  '/advice/:id/feedback',
  authenticate,
  roleGuard('farmer'),
  validateObjectId('id'),
  validate({ body: feedbackSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { followed, note } = req.body as z.infer<typeof feedbackSchema>;

      const result = await submitFeedback({
        adviceId: req.params.id,
        farmerId: req.user!.id,
        followed,
        note,
      });

      res.status(result.created ? 201 : 200).json({
        success: true,
        data: result.feedback,
        message: result.created ? 'Feedback recorded' : 'Feedback updated',
      });
    } catch (error) {
      next(error);
    }
  },
);

export const adviceRoutes = router;
