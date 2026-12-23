import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { MAX_PHOTO_BYTES } from '@agromind/shared';
import { AdminPlan, type IAdminPlanDocument } from '../models/AdminPlan.js';
import { authenticate } from '../middleware/auth.js';
import { roleGuard } from '../middleware/roleGuard.js';
import { validate } from '../middleware/validate.js';
import { AppError } from '../middleware/AppError.js';
import { resolveMediaForRead, resolveStoredMedia } from '../services/objectStorage.js';
import { imageBytesMatchClaimedType } from '../services/imageSignature.js';
import type { ICommunityMedia } from '@agromind/shared';

/**
 * আমার পরিকল্পনা (My Plans) — admin-only private plan gallery.
 * Every route requires an admin session and every query is scoped to
 * the signed-in admin, so plans are never visible to farmers, officers
 * or another admin. Photo storage reuses the community pipeline
 * (magic-byte check, B2 when configured, base64 fallback); PDF and
 * video are external http/https links only.
 */
const router = Router();
router.use(authenticate, roleGuard('admin'));


const httpUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .url()
  .refine((value) => /^https?:\/\//i.test(value), 'URL must start with http:// or https://');

const statusSchema = z.enum(['planned', 'in_progress', 'completed']);

const researchLinkSchema = z.object({
  label: z.string().trim().max(200).optional().default(''),
  url: httpUrlSchema,
});

const planFields = {
  progressPercent: z.number().int().min(0).max(100).optional(),
  deadline: z.coerce.date().nullish(),
  assignee: z.string().trim().max(120).nullish(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  costAmount: z.number().min(0).max(1_000_000_000).nullish(),
  researchLinks: z.array(researchLinkSchema).max(10).optional(),
};

const createPlanSchema = z.object({
  ...planFields,
  title: z.string().trim().min(1, 'Plan title is required').max(200),
  body: z.string().trim().max(10_000).optional().default(''),
  status: statusSchema.optional().default('planned'),
  photoDataUrl: z.string().max(4_000_000).nullish(),
  pdfUrl: httpUrlSchema.nullish(),
  videoUrl: httpUrlSchema.nullish(),
});

const updatePlanSchema = z
  .object({
    ...planFields,
    title: z.string().trim().min(1).max(200).optional(),
    body: z.string().trim().max(10_000).optional(),
    status: statusSchema.optional(),
    photoDataUrl: z.string().max(4_000_000).nullish(),
    pdfUrl: httpUrlSchema.nullish(),
    videoUrl: httpUrlSchema.nullish(),
  })
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update');

const listQuerySchema = z.object({
  status: statusSchema.optional(),
});

function validatePhoto(dataUrl: string): ICommunityMedia {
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

async function serialize(plan: IAdminPlanDocument) {
  const json = plan.toJSON() as Record<string, unknown>;
  json.photo = await resolveMediaForRead(
    (json.photo as ICommunityMedia | null | undefined) ?? null,
  );
  return json;
}

async function findOwnPlan(req: Request): Promise<IAdminPlanDocument> {
  const plan = await AdminPlan.findOne({ _id: req.params.id, owner: req.user!.id });
  if (!plan) throw new AppError('Plan not found', 404, 'NOT_FOUND');
  return plan;
}

// GET /api/admin/my-plans?status=completed
router.get(
  '/',
  validate({ query: listQuerySchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const filter: Record<string, unknown> = { owner: req.user!.id };
      if (req.query.status) filter.status = req.query.status;
      const plans = await AdminPlan.find(filter).sort({ createdAt: -1 }).limit(200);
      res.json({ success: true, data: await Promise.all(plans.map(serialize)) });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/admin/my-plans
router.post(
  '/',
  validate({ body: createPlanSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = req.body as z.infer<typeof createPlanSchema>;
      const photo = input.photoDataUrl
        ? await resolveStoredMedia(validatePhoto(input.photoDataUrl))
        : null;
      const completed = input.status === 'completed' || input.progressPercent === 100;
      const plan = await AdminPlan.create({
        owner: req.user!.id,
        title: input.title,
        body: input.body,
        status: completed ? 'completed' : input.status,
        progressPercent: completed ? 100 : (input.progressPercent ?? 0),
        deadline: input.deadline ?? null,
        assignee: input.assignee ?? null,
        tags: input.tags ?? [],
        costAmount: input.costAmount ?? null,
        researchLinks: input.researchLinks ?? [],
        photo,
        pdfUrl: input.pdfUrl ?? null,
        videoUrl: input.videoUrl ?? null,
        completedAt: completed ? new Date() : null,
      });
      res.status(201).json({ success: true, data: await serialize(plan) });
    } catch (error) {
      next(error);
    }
  },
);

// PATCH /api/admin/my-plans/:id — edit fields and/or mark complete.
router.patch(
  '/:id',
  validate({ body: updatePlanSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const plan = await findOwnPlan(req);
      const input = req.body as z.infer<typeof updatePlanSchema>;
      if (input.title !== undefined) plan.title = input.title;
      if (input.body !== undefined) plan.body = input.body;
      if (input.pdfUrl !== undefined) plan.pdfUrl = input.pdfUrl;
      if (input.videoUrl !== undefined) plan.videoUrl = input.videoUrl;
      if (input.photoDataUrl !== undefined) {
        plan.photo = input.photoDataUrl
          ? ((await resolveStoredMedia(validatePhoto(input.photoDataUrl))) as typeof plan.photo)
          : null;
      }
      if (input.progressPercent !== undefined) plan.progressPercent = input.progressPercent;
      if (input.deadline !== undefined) plan.deadline = input.deadline;
      if (input.assignee !== undefined) plan.assignee = input.assignee;
      if (input.tags !== undefined) plan.tags = input.tags;
      if (input.costAmount !== undefined) plan.costAmount = input.costAmount;
      if (input.researchLinks !== undefined) plan.researchLinks = input.researchLinks;
      if (input.status !== undefined) plan.status = input.status;
      // Explicit status wins so a completed plan can be reopened.
      if (input.status !== undefined && input.status !== 'completed' && plan.progressPercent === 100) {
        plan.progressPercent = 95;
      }
      if (plan.status === 'completed') plan.progressPercent = 100;
      else if (plan.progressPercent === 100 && input.progressPercent !== undefined) plan.status = 'completed';
      plan.completedAt =
        plan.status === 'completed' ? (plan.completedAt ?? new Date()) : null;
      await plan.save();
      res.json({ success: true, data: await serialize(plan) });
    } catch (error) {
      next(error);
    }
  },
);

// DELETE /api/admin/my-plans/:id
router.delete(
  '/:id',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const plan = await findOwnPlan(req);
      await plan.deleteOne();
      res.json({ success: true, data: { id: plan.id } });
    } catch (error) {
      next(error);
    }
  },
);

export const adminPlansRoutes = router;
