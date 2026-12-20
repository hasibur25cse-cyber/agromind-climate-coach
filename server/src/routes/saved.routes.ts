import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { AppError } from '../middleware/AppError.js';
import { SavedItem } from '../models/SavedItem.js';
import { AdviceRecord } from '../models/AdviceRecord.js';
import { Farm } from '../models/Farm.js';
import { CommunityPost } from '../models/CommunityPost.js';
import { districtsMatch } from '../services/districtScope.js';
import { userWriteRateLimiter } from '../middleware/rateLimiter.js';

const router = Router();

const createSchema = z.object({
  kind: z.enum(['advice', 'post']),
  refId: z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid id'),
});

// GET /api/saved — the signed-in user's bookmarks, newest first.
router.get('/', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const items = await SavedItem.find({ user: req.user!.id }).sort({ createdAt: -1 }).limit(200);
    res.json({ success: true, data: items.map((i) => i.toJSON()) });
  } catch (error) {
    next(error);
  }
});

// POST /api/saved — bookmark an advice record (own farm only) or a
// community post (must be visible to the user). Idempotent per item.
router.post(
  '/',
  authenticate,
  userWriteRateLimiter,
  validate({ body: createSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = req.user!;
      const { kind, refId } = req.body as z.infer<typeof createSchema>;
      let title = '';
      let body = '';
      let link: string | undefined;

      if (kind === 'advice') {
        const advice = await AdviceRecord.findById(refId);
        if (!advice) throw new AppError('Advice not found', 404, 'NOT_FOUND');
        const farm = await Farm.findById(advice.farm).select('owner name');
        if (!farm || (String(farm.owner) !== user.id && user.role !== 'admin')) {
          throw new AppError('Advice not found', 404, 'NOT_FOUND');
        }
        title = farm.name;
        body = advice.actions.map((a) => a.text).join('\n').slice(0, 2000);
        link = `/app/farms/${String(advice.farm)}?tab=advice`;
      } else {
        const post = await CommunityPost.findById(refId).populate('author', 'name');
        if (!post || (post.hidden && String(post.author?._id ?? post.author) !== user.id && user.role !== 'admin')) {
          throw new AppError('Community post not found', 404, 'NOT_FOUND');
        }
        if (
          post.scope === 'region' &&
          user.role !== 'admin' &&
          String(post.author?._id ?? post.author) !== user.id &&
          !districtsMatch(post.district, user.district)
        ) {
          throw new AppError('This post belongs to another district', 403, 'FORBIDDEN');
        }
        const authorName = (post.author as { name?: string } | null)?.name ?? '';
        title = authorName;
        body = (post.text || '').slice(0, 2000);
        link = '/app/community';
      }

      const existing = await SavedItem.findOne({ user: user.id, kind, refId });
      if (existing) {
        res.status(200).json({ success: true, data: existing.toJSON() });
        return;
      }
      const item = await SavedItem.create({ user: user.id, kind, refId, title, body, link });
      res.status(201).json({ success: true, data: item.toJSON() });
    } catch (error) {
      next(error);
    }
  },
);

// DELETE /api/saved/:id — remove own bookmark only.
router.delete(
  '/:id',
  authenticate,
  userWriteRateLimiter,
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const deleted = await SavedItem.findOneAndDelete({ _id: req.params.id, user: req.user!.id });
      if (!deleted) throw new AppError('Saved item not found', 404, 'NOT_FOUND');
      res.json({ success: true, data: { id: deleted.id } });
    } catch (error) {
      next(error);
    }
  },
);

export const savedRoutes = router;
