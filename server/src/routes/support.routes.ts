import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { SupportReport } from '../models/SupportReport.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { supportWriteRateLimiter } from '../middleware/rateLimiter.js';

const router = Router();

const supportReportSchema = z.object({
  category: z.enum(['app', 'advice', 'weather', 'other']),
  message: z.string().trim().min(1, 'Message is required').max(2000),
});

// POST /api/support/reports — in-app problem report from the Help page.
// Any authenticated role may file a report; reports are stored for admins
// to review in the database (no admin UI yet).
router.post(
  '/reports',
  authenticate,
  supportWriteRateLimiter,
  validate({ body: supportReportSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const report = await SupportReport.create({
        user: req.user!.id,
        category: req.body.category,
        message: req.body.message,
      });

      res.status(201).json({ success: true, data: report.toJSON() });
    } catch (error) {
      next(error);
    }
  },
);

export const supportRoutes = router;
