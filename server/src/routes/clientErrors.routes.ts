import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { ClientErrorReport } from '../models/ClientErrorReport.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { clientReportRateLimiter } from '../middleware/rateLimiter.js';

const router = Router();

const clientErrorSchema = z.object({
  kind: z.enum(['error', 'unhandledrejection']),
  message: z.string().trim().min(1).max(500),
  stack: z.string().max(4000).optional(),
  // Path only (client strips the query string); cap defensively anyway.
  url: z.string().trim().max(500).default(''),
});

// POST /api/client-errors — browser error report (signed-in users).
// Rate-limited and size-capped; stores message/stack/url only.
router.post(
  '/',
  authenticate,
  clientReportRateLimiter,
  validate({ body: clientErrorSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = req.body as z.infer<typeof clientErrorSchema>;
      const report = await ClientErrorReport.create({
        user: req.user!.id,
        kind: body.kind,
        message: body.message,
        stack: body.stack,
        url: body.url.split('?')[0].split('#')[0],
      });
      res.status(201).json({ success: true, data: { id: report.id } });
    } catch (error) {
      next(error);
    }
  },
);

export const clientErrorRoutes = router;
