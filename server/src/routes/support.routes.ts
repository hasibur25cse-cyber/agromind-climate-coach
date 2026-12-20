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

// GET /api/support/reports/mine — the signed-in user's own reports with
// status, newest first (Help page "আমার রিপোর্ট" list). Scoped to the
// caller only; other users' reports are never returned.
router.get(
  '/reports/mine',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const reports = await SupportReport.find({ user: req.user!.id })
        .sort({ createdAt: -1 })
        .limit(50);
      res.status(200).json({
        success: true,
        data: reports.map((report) => report.toJSON()),
      });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/support/reports — in-app problem report from the Help page.
// Any authenticated role may file a report; admins review them in the
// support inbox.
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
