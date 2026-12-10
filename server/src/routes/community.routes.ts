import { Router, Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import type { ICommunityMedia } from '@agromind/shared';
import { CommunityPost, ICommunityPostDocument } from '../models/CommunityPost.js';
import { CommunityComment } from '../models/CommunityComment.js';
import { authenticate } from '../middleware/auth.js';
import { roleGuard } from '../middleware/roleGuard.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { AppError } from '../middleware/AppError.js';
import { districtMatchClauses, districtsMatch, resolveDistrict } from '../services/districtScope.js';

const router = Router();

/** Hard cap for a photo post: ~2 MB of decoded image data. */
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

const mediaSchema = z.object({
  type: z.enum(['photo', 'video']),
  dataUrl: z.string().optional(),
  url: z.string().trim().max(2048).optional(),
});

const createPostSchema = z.object({
  text: z.string().trim().max(2000).optional().default(''),
  section: z.enum(['general', 'officer-advice']).optional().default('general'),
  scope: z.enum(['all', 'region']).optional().default('all'),
  isDisasterReport: z.boolean().optional().default(false),
  media: mediaSchema.nullish(),
});

const createCommentSchema = z.object({
  text: z.string().trim().min(1, 'Comment is required').max(1000),
});

const incentiveSchema = z.object({
  status: z.enum(['reviewing', 'arranged']),
});

type CreatePostInput = z.infer<typeof createPostSchema>;

/**
 * Validate and normalise post media. Photos arrive as base64 data URLs and
 * are size-capped; videos are external links only — binaries are rejected.
 */
function validateMedia(raw: CreatePostInput['media']): ICommunityMedia | null {
  if (!raw) return null;

  if (raw.type === 'photo') {
    const dataUrl = raw.dataUrl ?? '';
    const match = /^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
    if (!match) {
      throw new AppError(
        'Photo must be a valid image (PNG, JPEG, WebP or GIF) sent as a data URL',
        400,
        'INVALID_MEDIA',
      );
    }
    const bytes = Buffer.from(match[2], 'base64').length;
    if (bytes > MAX_PHOTO_BYTES) {
      throw new AppError('Photo is too large. Maximum size is 2 MB.', 400, 'MEDIA_TOO_LARGE');
    }
    return { type: 'photo', dataUrl };
  }

  // video
  const url = (raw.url ?? '').trim();
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new AppError('Video must be a valid link (YouTube, Facebook or http URL)', 400, 'INVALID_MEDIA');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AppError('Video link must start with http:// or https://', 400, 'INVALID_MEDIA');
  }
  return { type: 'video', url };
}

async function commentCounts(postIds: string[]): Promise<Map<string, number>> {
  if (postIds.length === 0) return new Map();
  // Aggregation pipelines are not schema-cast by Mongoose, so the string ids
  // must be converted to ObjectIds explicitly or the $match finds nothing.
  const objectIds = postIds.map((id) => new mongoose.Types.ObjectId(id));
  const rows = await CommunityComment.aggregate<{ _id: unknown; count: number }>([
    { $match: { post: { $in: objectIds } } },
    { $group: { _id: '$post', count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((row) => [String(row._id), row.count]));
}

function serializePost(post: ICommunityPostDocument, commentCount = 0): Record<string, unknown> {
  const json = post.toJSON() as unknown as Record<string, unknown>;
  json.commentCount = commentCount;
  return json;
}

async function findPostOr404(id: string): Promise<ICommunityPostDocument> {
  const post = await CommunityPost.findById(id).populate('author', 'name role district');
  if (!post) {
    throw new AppError('Community post not found', 404, 'NOT_FOUND');
  }
  return post;
}

// GET /api/community/posts?scope=all|region|advice&limit=50
// - all:    general posts for the whole country
// - region: region-scoped posts of the requester's own district
// - advice: the officer-advice section
router.get(
  '/posts',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const scope = typeof req.query.scope === 'string' ? req.query.scope : 'all';
      const rawLimit = Number.parseInt(typeof req.query.limit === 'string' ? req.query.limit : '', 10);
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 50;

      let filter: Record<string, unknown>;
      if (scope === 'advice') {
        filter = { section: 'officer-advice' };
      } else if (scope === 'region') {
        const clauses = districtMatchClauses(req.user!.district);
        if (clauses.length === 0) {
          res.status(200).json({ success: true, data: [] });
          return;
        }
        filter = { scope: 'region', $or: clauses };
      } else {
        filter = { section: 'general', scope: 'all' };
      }

      const posts = await CommunityPost.find(filter)
        .sort({ createdAt: -1 })
        .limit(limit)
        .populate('author', 'name role district');
      const counts = await commentCounts(posts.map((post) => post.id as string));

      res.status(200).json({
        success: true,
        data: posts.map((post) => serializePost(post, counts.get(post.id as string) ?? 0)),
      });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/community/posts — any authenticated user may post. The
// officer-advice section is reserved for approved officers.
router.post(
  '/posts',
  authenticate,
  validate({ body: createPostSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = req.user!;
      const input = req.body as CreatePostInput;
      const media = validateMedia(input.media);

      if (!input.text && !media) {
        throw new AppError('Write something or attach a photo / video link', 400, 'EMPTY_POST');
      }

      if (input.section === 'officer-advice' && (user.role !== 'officer' || !user.officerApproved)) {
        throw new AppError(
          'Only approved agriculture officers can post in the advice section',
          403,
          'FORBIDDEN',
        );
      }

      const authorDistrict = resolveDistrict(user.district)?.canonical ?? user.district;

      let district: string | undefined;
      if (input.scope === 'region') {
        if (!authorDistrict) {
          throw new AppError(
            'Set your district in your profile before posting to your region',
            400,
            'DISTRICT_REQUIRED',
          );
        }
        district = authorDistrict;
      }

      // Disaster reports only make sense inside a region, where the local
      // officer can act on them; the incentive workflow starts only when
      // there is photo/video evidence attached.
      const isDisasterReport = Boolean(input.isDisasterReport) && input.scope === 'region';
      const incentiveStatus = isDisasterReport && media ? 'requested' : 'none';

      const post = await CommunityPost.create({
        author: user.id,
        authorRole: user.role,
        authorDistrict,
        section: input.section,
        scope: input.scope,
        district,
        text: input.text,
        media,
        isDisasterReport,
        incentiveStatus,
      });
      await post.populate('author', 'name role district');

      res.status(201).json({ success: true, data: serializePost(post, 0) });
    } catch (error) {
      next(error);
    }
  },
);

// GET /api/community/posts/:id/comments — oldest first (conversation order).
router.get(
  '/posts/:id/comments',
  authenticate,
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await findPostOr404(req.params.id);
      const comments = await CommunityComment.find({ post: req.params.id })
        .sort({ createdAt: 1 })
        .limit(500)
        .populate('author', 'name role district');
      res.status(200).json({ success: true, data: comments.map((comment) => comment.toJSON()) });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/community/posts/:id/comments — any authenticated user can
// comment; officers' comments are the advice channel on farmer posts.
router.post(
  '/posts/:id/comments',
  authenticate,
  validateObjectId('id'),
  validate({ body: createCommentSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await findPostOr404(req.params.id);
      const comment = await CommunityComment.create({
        post: req.params.id,
        author: req.user!.id,
        authorRole: req.user!.role,
        text: (req.body as z.infer<typeof createCommentSchema>).text,
      });
      await comment.populate('author', 'name role district');
      res.status(201).json({ success: true, data: comment.toJSON() });
    } catch (error) {
      next(error);
    }
  },
);

// PATCH /api/community/posts/:id/incentive — an approved officer of the
// post's own district moves a disaster report through the government
// incentive (প্রণোদনা) workflow: requested → reviewing → arranged.
router.patch(
  '/posts/:id/incentive',
  authenticate,
  roleGuard('officer'),
  validateObjectId('id'),
  validate({ body: incentiveSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const post = await findPostOr404(req.params.id);

      if (!post.isDisasterReport) {
        throw new AppError('Only disaster reports have incentive tracking', 400, 'NOT_DISASTER_REPORT');
      }
      if (!districtsMatch(post.district, req.user!.district)) {
        throw new AppError(
          'Only officers of this district can manage its incentive requests',
          403,
          'FORBIDDEN',
        );
      }

      post.incentiveStatus = (req.body as z.infer<typeof incentiveSchema>).status;
      await post.save();

      const counts = await commentCounts([post.id as string]);
      res.status(200).json({ success: true, data: serializePost(post, counts.get(post.id as string) ?? 0) });
    } catch (error) {
      next(error);
    }
  },
);

export const communityRoutes = router;
