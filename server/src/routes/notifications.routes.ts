import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { AppError } from '../middleware/AppError.js';
import { announcementWriteRateLimiter } from '../middleware/rateLimiter.js';
import {
  createNotification,
  listForUser,
  markAllRead,
  markRead,
} from '../services/notifications.js';
import { districtsMatch, resolveDistrict } from '../services/districtScope.js';
import { generateCropTaskReminders } from '../services/cropTaskReminders.js';

const router = Router();

/** Internal app path only — never an external URL (open-redirect guard). */
const internalLink = z
  .string()
  .trim()
  .max(300)
  .regex(/^\/(?!\/)/, 'Link must be an internal path starting with /')
  .optional();

const createSchema = z.object({
  audience: z.enum(['all', 'district']),
  district: z.string().trim().min(1).max(80).optional(),
  title: z.string().trim().min(1, 'Title is required').max(160),
  body: z.string().trim().min(1, 'Body is required').max(1000),
  link: internalLink,
});

// GET /api/notifications — bell feed for the signed-in user.
router.get(
  '/',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await generateCropTaskReminders(req.user!.id);
      const data = await listForUser({ id: req.user!.id, district: req.user!.district });
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/notifications/read-all — declared before /:id/read.
router.post(
  '/read-all',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const updated = await markAllRead({ id: req.user!.id, district: req.user!.district });
      res.json({ success: true, data: { updated } });
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  '/:id/read',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const ok = await markRead(req.params.id, {
        id: req.user!.id,
        district: req.user!.district,
      });
      if (!ok) {
        throw new AppError('Notification not found', 404, 'NOT_FOUND');
      }
      res.json({ success: true, data: { read: true } });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/notifications — announcement. Admin: all districts or one
// named district. Approved officer: own district only. Farmer: forbidden.
router.post(
  '/',
  authenticate,
  announcementWriteRateLimiter,
  validate({ body: createSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = req.user!;
      const { audience, district, title, body, link } = req.body as z.infer<typeof createSchema>;

      let targetDistrict: string | undefined;
      if (user.role === 'admin') {
        if (audience === 'district') {
          const resolved = resolveDistrict(district);
          if (!resolved?.matched) {
            throw new AppError('A valid district is required', 400, 'VALIDATION_ERROR');
          }
          targetDistrict = resolved.canonical;
        }
      } else if (user.role === 'officer') {
        if (!user.officerApproved) {
          throw new AppError('Only approved officers can send announcements', 403, 'FORBIDDEN');
        }
        if (audience !== 'district') {
          throw new AppError('Officers may only announce to their own district', 403, 'FORBIDDEN');
        }
        const own = resolveDistrict(user.district);
        if (!own) {
          throw new AppError('Officer account has no district set', 400, 'VALIDATION_ERROR');
        }
        if (district && !districtsMatch(district, user.district)) {
          throw new AppError('Officers may only announce to their own district', 403, 'FORBIDDEN');
        }
        targetDistrict = own.canonical;
      } else {
        throw new AppError('Farmers cannot send announcements', 403, 'FORBIDDEN');
      }

      const created = await createNotification({
        audience,
        district: targetDistrict,
        type: 'announcement',
        title,
        body,
        link,
        readBy: [user.id],
      });
      if (!created) {
        throw new AppError('Could not create notification', 500, 'INTERNAL_ERROR');
      }
      res.status(201).json({ success: true, data: created.toJSON() });
    } catch (error) {
      next(error);
    }
  },
);

export const notificationRoutes = router;
