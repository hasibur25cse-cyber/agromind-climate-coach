import { Router, Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { MAX_PHOTO_BYTES, type ICommunityMedia } from '@agromind/shared';
import { CommunityPost, ICommunityPostDocument } from '../models/CommunityPost.js';
import { CommunityComment } from '../models/CommunityComment.js';
import { CommunityPostReport } from '../models/CommunityPostReport.js';
import { CoopGroup, ICoopGroupDocument } from '../models/CoopGroup.js';
import { AuditLog } from '../models/AuditLog.js';
import { authenticate } from '../middleware/auth.js';
import { roleGuard } from '../middleware/roleGuard.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { communityWriteRateLimiter } from '../middleware/rateLimiter.js';
import { AppError } from '../middleware/AppError.js';
import { districtMatchClauses, districtsMatch, resolveDistrict } from '../services/districtScope.js';
import { notifyOfficerAdvice } from '../services/push.js';
import { publishLiveEvent } from '../services/eventBus.js';
import { dispatchWebhookEvent } from '../services/webhooks.js';
import { resolveMediaForRead, resolveStoredMedia } from '../services/objectStorage.js';
import { imageBytesMatchClaimedType } from '../services/imageSignature.js';

const router = Router();

/** Re-exported for existing imports; canonical value lives in @agromind/shared. */
export { MAX_PHOTO_BYTES };

/**
 * Author fields exposed with posts/comments. `officerApproved` is the live
 * approval flag — the client shows the "verified officer" badge only when
 * role is 'officer' AND officerApproved is true.
 */
const AUTHOR_SELECT = 'name role district officerApproved';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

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
    const decoded = Buffer.from(match[2], 'base64');
    if (decoded.length === 0) {
      throw new AppError('Photo appears to be empty', 400, 'INVALID_MEDIA');
    }
    if (decoded.length > MAX_PHOTO_BYTES) {
      throw new AppError('Photo is too large. Maximum size is 2 MB.', 400, 'MEDIA_TOO_LARGE');
    }
    if (!imageBytesMatchClaimedType(match[1], decoded)) {
      throw new AppError('Photo content does not match its image type', 400, 'INVALID_MEDIA');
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

async function serializePost(
  post: ICommunityPostDocument,
  commentCount = 0,
): Promise<Record<string, unknown>> {
  const json = post.toJSON() as unknown as Record<string, unknown>;
  json.pinned = Boolean(json.pinned);
  json.hidden = Boolean(json.hidden);
  json.commentCount = commentCount;
  // B2 photos persist only the object key (private bucket); attach a
  // fresh presigned display URL for this response.
  json.media = await resolveMediaForRead(
    (json.media as ICommunityMedia | null | undefined) ?? null,
  );
  return json;
}

/**
 * Serialise a plain object from the listing aggregation (pinned-first sort
 * needs $ifNull so legacy posts without the pinned field order correctly).
 * Mirrors the shape serializePost produces for Mongoose documents.
 */
async function serializeAggregatedPost(
  doc: Record<string, unknown>,
  commentCount = 0,
): Promise<Record<string, unknown>> {
  const { _id, __v, pinnedFlag, ...rest } = doc;
  const author = rest.author as
    | (Record<string, unknown> & { toJSON?: () => Record<string, unknown> })
    | null
    | undefined;
  if (author && typeof author === 'object') {
    // Model.populate on aggregation results yields Mongoose documents —
    // spreading one loses its schema fields, so go through toJSON.
    const authorJson =
      typeof author.toJSON === 'function' ? author.toJSON() : { ...author };
    if ('_id' in authorJson) {
      authorJson.id = String(authorJson._id);
      delete authorJson._id;
    }
    delete authorJson.__v;
    rest.author = authorJson;
  }
  rest.media = await resolveMediaForRead(
    (rest.media as ICommunityMedia | null | undefined) ?? null,
  );
  return {
    ...rest,
    id: String(_id),
    pinned: Boolean(rest.pinned),
    hidden: Boolean(rest.hidden),
    pinnedBy: rest.pinnedBy ? String(rest.pinnedBy) : null,
    pinnedAt: rest.pinnedAt ?? null,
    commentCount,
  };
}

/**
 * Region-scoped posts are visible only inside their district (author,
 * district members, admins). The listing already filtered by district,
 * but comment read/write by post id did not — any authenticated user
 * could read and join another district's regional thread.
 */
function assertPostVisible(post: ICommunityPostDocument, user: NonNullable<Request['user']>): void {
  if (post.hidden && user.role !== 'admin' && String(post.author?._id ?? post.author) !== user.id) {
    throw new AppError('Community post not found', 404, 'NOT_FOUND');
  }
  if (post.scope !== 'region') return;
  if (user.role === 'admin') return;
  if (String((post.author as { _id?: unknown })?._id ?? post.author) === user.id) return;
  if (districtsMatch(post.district, user.district)) return;
  throw new AppError('This post belongs to another district', 403, 'FORBIDDEN');
}

async function findPostOr404(id: string): Promise<ICommunityPostDocument> {
  const post = await CommunityPost.findById(id).populate('author', AUTHOR_SELECT);
  if (!post) {
    throw new AppError('Community post not found', 404, 'NOT_FOUND');
  }
  return post;
}

// GET /api/community/posts?scope=all|region|advice&limit=50&q=text
// - all:    general posts for the whole country
// - region: region-scoped posts of the requester's own district
// - advice: the officer-advice section
// - q:      optional case-insensitive text search, combined with scope
// Pinned posts always sort first within the listing.
router.get(
  '/posts',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const scope = typeof req.query.scope === 'string' ? req.query.scope : 'all';
      const rawLimit = Number.parseInt(typeof req.query.limit === 'string' ? req.query.limit : '', 10);
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 50;
      const query = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';

      let filter: Record<string, unknown>;
      if (scope === 'advice') {
        if (req.user!.role === 'admin') {
          filter = { section: 'officer-advice' };
        } else {
          const clauses = districtMatchClauses(req.user!.district);
          filter = {
            section: 'officer-advice',
            $or: [
              { scope: { $ne: 'region' } },
              { author: req.user!.id },
              ...(clauses.length ? [{ scope: 'region', $or: clauses }] : []),
            ],
          };
        }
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

      filter = { ...filter, hidden: { $ne: true } };
      if (query) {
        filter = { ...filter, text: { $regex: escapeRegex(query), $options: 'i' } };
      }

      // Aggregation so legacy posts without the pinned field still order
      // correctly ($ifNull), with pinned posts first in every listing.
      const posts = await CommunityPost.aggregate<Record<string, unknown>>([
        { $match: filter },
        { $addFields: { pinnedFlag: { $ifNull: ['$pinned', false] } } },
        { $sort: { pinnedFlag: -1, createdAt: -1 } },
        { $limit: limit },
      ]);
      await CommunityPost.populate(posts, { path: 'author', select: AUTHOR_SELECT });
      const counts = await commentCounts(posts.map((post) => String(post._id)));

      res.status(200).json({
        success: true,
        data: await Promise.all(
          posts.map((post) =>
            serializeAggregatedPost(post, counts.get(String(post._id)) ?? 0),
          ),
        ),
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
  communityWriteRateLimiter,
  validate({ body: createPostSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = req.user!;
      const input = req.body as CreatePostInput;
      // Track 5: photos go to Backblaze B2 when configured (stored as
      // media.key, presigned per read); otherwise base64 as before.
      // A B2 failure falls back to base64 — the post is never lost.
      const media = await resolveStoredMedia(validateMedia(input.media));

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
      await post.populate('author', AUTHOR_SELECT);

      // Push-notify the district's farmers about new officer advice.
      // Fire-and-forget: delivery must never fail the post itself.
      if (input.section === 'officer-advice') {
        void notifyOfficerAdvice({
          district: district ?? authorDistrict,
          authorId: user.id,
          officerName: user.name,
          preview: input.text ?? '',
        }).catch(() => undefined);
      }

      // Round 3 track C: SSE live signal + signed outbound webhook
      // (dispatch env-gated by WEBHOOKS_ENABLED; both fire-and-forget so
      // delivery can never fail the post itself).
      const eventDistrict =
        input.section === 'officer-advice'
          ? (district ?? authorDistrict ?? null)
          : (district ?? null);
      const eventPayload = {
        postId: post.id,
        section: input.section,
        scope: input.scope,
        district: eventDistrict,
        authorRole: user.role,
        authorName: user.name,
        preview: (input.text ?? '').slice(0, 200),
      };
      publishLiveEvent({
        type:
          input.section === 'officer-advice'
            ? 'officer_advice.created'
            : 'community.post.created',
        district: eventDistrict,
        payload: eventPayload,
      });
      if (input.section === 'officer-advice') {
        void dispatchWebhookEvent('officer_advice.created', eventPayload).catch(
          () => undefined,
        );
      }

      res.status(201).json({ success: true, data: await serializePost(post, 0) });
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
      const post = await findPostOr404(req.params.id);
      assertPostVisible(post, req.user!);
      // Latest 500, presented oldest-first: sorting ascending with a cap
      // hid every comment after the first 500 forever.
      const comments = await CommunityComment.find({ post: req.params.id })
        .sort({ createdAt: -1 })
        .limit(500)
        .populate('author', AUTHOR_SELECT);
      comments.reverse();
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
  communityWriteRateLimiter,
  validateObjectId('id'),
  validate({ body: createCommentSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const post = await findPostOr404(req.params.id);
      assertPostVisible(post, req.user!);
      const comment = await CommunityComment.create({
        post: req.params.id,
        author: req.user!.id,
        authorRole: req.user!.role,
        text: (req.body as z.infer<typeof createCommentSchema>).text,
      });
      await comment.populate('author', AUTHOR_SELECT);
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
  communityWriteRateLimiter,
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
      // Workflow is requested -> reviewing -> arranged. 'none' means no
      // photo/video evidence was attached, so it can never enter the
      // workflow; skipping or reversing steps is also rejected.
      const nextStatus = (req.body as z.infer<typeof incentiveSchema>).status;
      const allowed: Record<string, string[]> = {
        requested: ['reviewing'],
        reviewing: ['arranged'],
        arranged: [],
        none: [],
      };
      if (!(allowed[post.incentiveStatus] ?? []).includes(nextStatus)) {
        throw new AppError(
          `Incentive status cannot move from ${post.incentiveStatus} to ${nextStatus}`,
          409,
          'INVALID_INCENTIVE_TRANSITION',
        );
      }

      post.incentiveStatus = (req.body as z.infer<typeof incentiveSchema>).status;
      await post.save();

      const counts = await commentCounts([post.id as string]);
      res.status(200).json({ success: true, data: await serializePost(post, counts.get(post.id as string) ?? 0) });
    } catch (error) {
      next(error);
    }
  },
);

// PATCH /api/community/posts/:id/pin — toggle the pinned state. Only
// approved officers and admins may pin (roleGuard also blocks unapproved
// officer accounts); farmers get 403. Pinned posts sort first in listings.
router.patch(
  '/posts/:id/pin',
  authenticate,
  communityWriteRateLimiter,
  roleGuard('officer', 'admin'),
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const post = await findPostOr404(req.params.id);
      if (
        req.user!.role === 'officer' &&
        post.scope === 'region' &&
        !districtsMatch(post.district, req.user!.district)
      ) {
        throw new AppError(
          'Only officers of this district can pin its regional posts',
          403,
          'FORBIDDEN',
        );
      }

      if (post.pinned) {
        post.pinned = false;
        post.pinnedBy = null;
        post.pinnedAt = null;
      } else {
        post.pinned = true;
        post.pinnedBy = new mongoose.Types.ObjectId(req.user!.id);
        post.pinnedAt = new Date();
      }
      await post.save();

      const counts = await commentCounts([post.id as string]);
      res.status(200).json({ success: true, data: await serializePost(post, counts.get(post.id as string) ?? 0) });
    } catch (error) {
      next(error);
    }
  },
);

// DELETE /api/community/posts/:id — the author deletes their own post
// (photo/video included) with its comments. Anyone else gets 403; admin
// moderation delete lives in admin.routes.ts.
router.delete(
  '/posts/:id',
  authenticate,
  communityWriteRateLimiter,
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const post = await CommunityPost.findById(req.params.id);
      if (!post) {
        throw new AppError('Community post not found', 404, 'NOT_FOUND');
      }
      if (String(post.author) !== req.user!.id) {
        throw new AppError('Only the author can delete this post', 403, 'FORBIDDEN');
      }
      await post.deleteOne();
      const deletedComments = await CommunityComment.deleteMany({ post: post._id });
      await AuditLog.create({
        actor: req.user!.id,
        action: 'community_post_delete',
        entity: 'community_post',
        entityId: post.id,
        meta: {
          author: String(post.author),
          ownPost: true,
          deletedComments: deletedComments.deletedCount ?? 0,
        },
      });
      res.status(200).json({
        success: true,
        data: { id: post.id, deletedComments: deletedComments.deletedCount ?? 0 },
        message: 'Community post deleted',
      });
    } catch (error) {
      next(error);
    }
  },
);

// --- Cooperative groups (Round 4, Track D point 9) -----------------------
// Minimal by design: create (name + district), join/leave, member count,
// and one shared plan note editable by the creator only. Group activity
// reuses the Round-3 SSE bus ('community.group.updated', district-scoped)
// as a "something changed, refresh" signal — never the source of truth.

const createGroupSchema = z.object({
  name: z.string().trim().min(2).max(80),
  district: z.string().trim().min(1).max(60).optional(),
});

const planNoteSchema = z.object({
  planNote: z.string().trim().max(1000),
});

function serializeGroup(group: ICoopGroupDocument, userId: string): Record<string, unknown> {
  const memberIds = group.members.map((member) => String(member));
  return {
    id: String(group._id),
    name: group.name,
    district: group.district,
    creatorId: String(group.creator),
    memberCount: memberIds.length,
    isMember: memberIds.includes(userId),
    isCreator: String(group.creator) === userId,
    planNote: group.planNote,
    createdAt: group.createdAt,
    updatedAt: group.updatedAt,
  };
}

async function findGroupOr404(id: string): Promise<ICoopGroupDocument> {
  const group = await CoopGroup.findById(id);
  if (!group) {
    throw new AppError('Cooperative group not found', 404, 'NOT_FOUND');
  }
  return group;
}

function publishGroupEvent(group: ICoopGroupDocument, action: string): void {
  publishLiveEvent({
    type: 'community.group.updated',
    district: group.district,
    payload: { groupId: String(group._id), action, memberCount: group.members.length },
  });
}

// GET /api/community/groups — all groups, newest first (capped).
router.get(
  '/groups',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const groups = await CoopGroup.find().sort({ createdAt: -1 }).limit(100);
      res.status(200).json({
        success: true,
        data: groups.map((group) => serializeGroup(group, req.user!.id)),
      });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/community/groups — creator is automatically the first member.
// District defaults to the creator's profile district.
router.post(
  '/groups',
  authenticate,
  communityWriteRateLimiter,
  validate({ body: createGroupSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = req.body as z.infer<typeof createGroupSchema>;
      const district =
        resolveDistrict(input.district ?? req.user!.district)?.canonical ??
        input.district ??
        req.user!.district;
      if (!district) {
        throw new AppError(
          'Set your district in your profile or provide one for the group',
          400,
          'DISTRICT_REQUIRED',
        );
      }
      const group = await CoopGroup.create({
        name: input.name,
        district,
        creator: req.user!.id,
        members: [req.user!.id],
        planNote: '',
      });
      publishGroupEvent(group, 'created');
      res.status(201).json({ success: true, data: serializeGroup(group, req.user!.id) });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/community/groups/:id/join — idempotent.
router.post(
  '/groups/:id/join',
  authenticate,
  communityWriteRateLimiter,
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.id;
      // Atomic $addToSet: read-modify-save lost concurrent joins (and
      // could 500 on version conflicts).
      const group = await CoopGroup.findByIdAndUpdate(
        req.params.id,
        { $addToSet: { members: new mongoose.Types.ObjectId(userId) } },
        { new: true },
      );
      if (!group) throw new AppError('Cooperative group not found', 404, 'NOT_FOUND');
      publishGroupEvent(group, 'member_joined');
      res.status(200).json({ success: true, data: serializeGroup(group, userId) });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/community/groups/:id/leave — idempotent; the creator may also
// leave (the group and its plan note remain for the other members).
router.post(
  '/groups/:id/leave',
  authenticate,
  communityWriteRateLimiter,
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.id;
      const group = await CoopGroup.findByIdAndUpdate(
        req.params.id,
        { $pull: { members: new mongoose.Types.ObjectId(userId) } },
        { new: true },
      );
      if (!group) throw new AppError('Cooperative group not found', 404, 'NOT_FOUND');
      publishGroupEvent(group, 'member_left');
      res.status(200).json({ success: true, data: serializeGroup(group, userId) });
    } catch (error) {
      next(error);
    }
  },
);

// PATCH /api/community/groups/:id/plan — shared plan note, creator only.
router.patch(
  '/groups/:id/plan',
  authenticate,
  communityWriteRateLimiter,
  validateObjectId('id'),
  validate({ body: planNoteSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const group = await findGroupOr404(req.params.id);
      if (String(group.creator) !== req.user!.id) {
        throw new AppError('Only the group creator can edit the shared plan note', 403, 'FORBIDDEN');
      }
      group.planNote = (req.body as z.infer<typeof planNoteSchema>).planNote;
      await group.save();
      publishGroupEvent(group, 'plan_updated');
      res.status(200).json({ success: true, data: serializeGroup(group, req.user!.id) });
    } catch (error) {
      next(error);
    }
  },
);


const reportSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

// POST /api/community/posts/:id/report — one report per user per post;
// a second report is a 409 (unique index is the backstop).
router.post(
  '/posts/:id/report',
  authenticate,
  communityWriteRateLimiter,
  validateObjectId('id'),
  validate({ body: reportSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const post = await findPostOr404(req.params.id);
      assertPostVisible(post, req.user!);
      if (String(post.author?._id ?? post.author) === req.user!.id) {
        throw new AppError('You cannot report your own post', 400, 'OWN_POST');
      }
      const existing = await CommunityPostReport.findOne({
        post: post._id,
        reporter: req.user!.id,
      });
      if (existing) {
        throw new AppError('You have already reported this post', 409, 'ALREADY_REPORTED');
      }
      const report = await CommunityPostReport.create({
        post: post._id,
        reporter: req.user!.id,
        reason: (req.body as z.infer<typeof reportSchema>).reason || undefined,
      });
      const reportCount = await CommunityPostReport.countDocuments({
        post: post._id,
        status: 'open',
      });
      res.status(201).json({
        success: true,
        data: { id: report.id, postId: post.id, reportCount },
      });
    } catch (error) {
      next(error);
    }
  },
);

export const communityRoutes = router;
