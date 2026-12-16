import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import type { ICommunityMedia } from '@agromind/shared';
import {
  MarketplaceListing,
  MarketplaceRequest,
  MARKETPLACE_TYPES,
  requestKindForType,
  type IMarketplaceListingDocument,
  type MarketplaceType,
} from '../models/Marketplace.js';
import { authenticate } from '../middleware/auth.js';
import { roleGuard } from '../middleware/roleGuard.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { marketplaceWriteRateLimiter } from '../middleware/rateLimiter.js';
import { AppError } from '../middleware/AppError.js';
import { publishLiveEvent } from '../services/eventBus.js';
import { dispatchWebhookEvent } from '../services/webhooks.js';
import { resolveMediaForRead, resolveStoredMedia } from '../services/objectStorage.js';
import { cacheDelete, cacheGetJson, cacheSetJson } from '../services/cache.js';
import { districtMatchClauses, resolveDistrict } from '../services/districtScope.js';
import { imageBytesMatchClaimedType } from '../services/imageSignature.js';

/**
 * Marketplace (Round 4, track C) — dealer listings, "বিক্রির জন্য" crop
 * sale listings and equipment-rental listings behind ONE simple API for
 * the single /app/marketplace page.
 *
 *   GET    /api/marketplace/listings?type=&district=&mine=1&all=1
 *   POST   /api/marketplace/listings                  (auth, rate-limited)
 *   PATCH  /api/marketplace/listings/:id              (owner only)
 *   DELETE /api/marketplace/listings/:id              (owner or admin)
 *   PATCH  /api/marketplace/listings/:id/moderation   (admin: approve/hide)
 *   POST   /api/marketplace/listings/:id/requests     (auth, not own)
 *   GET    /api/marketplace/requests?box=inbox|sent
 *   PATCH  /api/marketplace/requests/:id              (recipient: new|done)
 *
 * Rules: listings are only ever user-created (nothing seeded); new and
 * edited listings are `pending` until an admin approves them; the public
 * list shows approved listings only, owners see their own in any state,
 * admins can list everything for moderation. Requests are plain message
 * records — order (dealer), buyer interest (sale) or booking (equipment)
 * — with NO payment flow. A new request notifies the listing owner over
 * the existing SSE stream (user-scoped) and fires the existing signed
 * webhook dispatch (env-gated by WEBHOOKS_ENABLED). Photos reuse the
 * community B2/base64 media flow. The approved public list is cached for
 * 60s through the existing Redis/memory cache and invalidated on every
 * listing mutation.
 */

const router = Router();

const OWNER_SELECT = 'name role district';
const LIST_CACHE_TTL_SECONDS = 60;
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

const phoneSchema = z
  .string()
  .trim()
  .min(6)
  .max(30)
  .regex(/^[+0-9][0-9\s-]*$/, 'Phone number looks invalid')
  .refine((value) => value.replace(/\D/g, '').length >= 6, 'Phone number looks invalid');

const productSchema = z.object({
  name: z.string().trim().min(1).max(120),
  priceTk: z.number().min(0).max(100_000_000).optional(),
  unit: z.string().trim().min(1).max(40).optional(),
});

const mediaSchema = z.object({
  type: z.literal('photo'),
  dataUrl: z.string().min(1),
});

const listingFields = {
  title: z.string().trim().min(2).max(160),
  district: z.string().trim().min(2).max(100),
  phone: phoneSchema.optional(),
  description: z.string().trim().max(1000).optional(),
  products: z.array(productSchema).max(30).optional(),
  crop: z.string().trim().min(1).max(120).optional(),
  quantity: z.number().positive().max(1_000_000_000).optional(),
  quantityUnit: z.string().trim().min(1).max(40).optional(),
  expectedPriceTk: z.number().min(0).max(100_000_000).optional(),
  dailyRateTk: z.number().min(0).max(100_000_000).optional(),
  media: mediaSchema.nullish(),
};

function refineByType(
  value: { type?: MarketplaceType } & Record<string, unknown>,
  ctx: z.RefinementCtx,
): void {
  // Type-specific minimums; everything else stays optional so the form
  // (and the API) stays simple.
  if (value.type === 'dealer') {
    if (!value.phone) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['phone'],
        message: 'Dealer phone number is required',
      });
    }
    if (!Array.isArray(value.products) || value.products.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['products'],
        message: 'Add at least one product',
      });
    }
  }
  if (value.type === 'sale') {
    if (!value.crop) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['crop'], message: 'Crop is required' });
    }
    if (value.quantity === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['quantity'],
        message: 'Quantity is required',
      });
    }
  }
}

const createListingSchema = z
  .object({ type: z.enum(MARKETPLACE_TYPES), ...listingFields })
  .superRefine(refineByType);

const updateListingSchema = z
  .object({
    title: listingFields.title.optional(),
    district: listingFields.district.optional(),
    phone: listingFields.phone,
    description: listingFields.description,
    products: listingFields.products,
    crop: listingFields.crop,
    quantity: listingFields.quantity,
    quantityUnit: listingFields.quantityUnit,
    expectedPriceTk: listingFields.expectedPriceTk,
    dailyRateTk: listingFields.dailyRateTk,
    media: listingFields.media,
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update' });

const moderationSchema = z.object({ status: z.enum(['approved', 'hidden']) });

const createRequestSchema = z.object({
  message: z.string().trim().min(1).max(1000),
  contactPhone: phoneSchema.optional(),
});

const updateRequestSchema = z.object({ status: z.enum(['new', 'done']) });

type CreateListingInput = z.infer<typeof createListingSchema>;

/** Validate the optional photo exactly like community posts (≤2 MB). */
function validatePhoto(raw: CreateListingInput['media']): ICommunityMedia | null {  if (!raw) return null;
  const match = /^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/.exec(raw.dataUrl);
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
  return { type: 'photo', dataUrl: raw.dataUrl };
}

async function serializeListing(
  listing: IMarketplaceListingDocument,
): Promise<Record<string, unknown>> {
  const json = listing.toJSON() as unknown as Record<string, unknown>;
  // B2 photos persist only the object key; attach a fresh presigned URL.
  json.media = await resolveMediaForRead(
    (json.media as ICommunityMedia | null | undefined) ?? null,
  );
  return json;
}

function listCacheKey(type: string | null, district: string | null): string {
  // Canonicalise the district so alias spellings (Bogra/Bangla) share one
  // cache entry — otherwise invalidation by canonical name missed them.
  const canonical = district
    ? (resolveDistrict(district)?.canonical ?? district.trim()).toLowerCase()
    : 'all';
  return `marketplace:listings:${type ?? 'all'}:${canonical}`;
}

/** Drop every cached public-list variant a listing could appear in. */
async function invalidateListCache(listing: { type: string; district: string }): Promise<void> {
  await Promise.all([
    cacheDelete(listCacheKey(null, null)),
    cacheDelete(listCacheKey(listing.type, null)),
    cacheDelete(listCacheKey(null, listing.district)),
    cacheDelete(listCacheKey(listing.type, listing.district)),
  ]);
}

async function findListingOr404(id: string): Promise<IMarketplaceListingDocument> {
  const listing = await MarketplaceListing.findById(id).populate('owner', OWNER_SELECT);
  if (!listing) throw new AppError('Listing not found', 404, 'NOT_FOUND');
  return listing;
}

function ownerIdOf(listing: IMarketplaceListingDocument): string {
  const owner = listing.owner as unknown as { _id?: unknown } | string;
  if (owner && typeof owner === 'object' && '_id' in owner) return String(owner._id);
  return String(owner);
}

// GET /listings — approved listings for everyone; ?mine=1 the caller's
// own in any status; ?all=1 (admin only) everything for moderation.
router.get(
  '/listings',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const type =
        typeof req.query.type === 'string' &&
        (MARKETPLACE_TYPES as readonly string[]).includes(req.query.type)
          ? (req.query.type as MarketplaceType)
          : null;
      const district =
        typeof req.query.district === 'string' && req.query.district.trim()
          ? req.query.district.trim().slice(0, 100)
          : null;
      const mine = req.query.mine === '1';
      const all = req.query.all === '1';
      if (all && req.user!.role !== 'admin') {
        throw new AppError('Only admins can list all listings', 403, 'FORBIDDEN');
      }

      const cacheable = !mine && !all;
      const cacheKey = listCacheKey(type, district);
      if (cacheable) {
        const cached = await cacheGetJson<Record<string, unknown>[]>(cacheKey);
        if (cached) {
          res.json({ success: true, data: cached });
          return;
        }
      }

      const filter: Record<string, unknown> = {};
      if (type) filter.type = type;
      if (district) filter.$or = districtMatchClauses(district);
      if (mine) filter.owner = req.user!.id;
      else if (!all) filter.status = 'approved';

      const listings = await MarketplaceListing.find(filter)
        .sort({ createdAt: -1 })
        .limit(200)
        .populate('owner', OWNER_SELECT);
      const data = await Promise.all(listings.map(serializeListing));
      if (cacheable) await cacheSetJson(cacheKey, data, LIST_CACHE_TTL_SECONDS);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },
);

// POST /listings — any logged-in user registers a listing; it starts
// pending admin approval.
router.post(
  '/listings',
  authenticate,
  roleGuard('farmer', 'officer', 'admin'),
  marketplaceWriteRateLimiter,
  validate({ body: createListingSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const input = req.body as CreateListingInput;
      // Photo → B2 when configured (key only), else base64 — same flow
      // and fallback as community posts.
      const media = await resolveStoredMedia(validatePhoto(input.media));
      const listing = await MarketplaceListing.create({
        type: input.type,
        owner: req.user!.id,
        title: input.title,
        district: resolveDistrict(input.district)?.canonical ?? input.district,
        phone: input.phone,
        description: input.description,
        products: input.type === 'dealer' ? (input.products ?? []) : [],
        crop: input.type === 'sale' ? input.crop : undefined,
        quantity: input.type === 'sale' ? input.quantity : undefined,
        quantityUnit: input.type === 'sale' ? input.quantityUnit : undefined,
        expectedPriceTk: input.type === 'sale' ? input.expectedPriceTk : undefined,
        dailyRateTk: input.type === 'equipment' ? input.dailyRateTk : undefined,
        media,
        status: 'pending',
      });
      await listing.populate('owner', OWNER_SELECT);
      await invalidateListCache(listing);
      res.status(201).json({ success: true, data: await serializeListing(listing) });
    } catch (error) {
      next(error);
    }
  },
);

// PATCH /listings/:id — owner only; edited content goes back to pending.
router.patch(
  '/listings/:id',
  authenticate,
  validateObjectId('id'),
  marketplaceWriteRateLimiter,
  validate({ body: updateListingSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const listing = await findListingOr404(req.params.id);
      if (ownerIdOf(listing) !== req.user!.id) {
        throw new AppError('Only the listing owner can edit this listing', 403, 'FORBIDDEN');
      }
      const input = req.body as z.infer<typeof updateListingSchema>;
      const previousDistrict = listing.district;
      const { media, ...fields } = input;
      // Strip fields that do not belong to this listing type (create
      // already does; update previously let a sale listing gain dealer
      // products / equipment rates).
      if (listing.type !== 'dealer') delete fields.products;
      if (listing.type !== 'sale') {
        delete fields.crop;
        delete fields.quantity;
        delete fields.quantityUnit;
        delete fields.expectedPriceTk;
      }
      if (listing.type !== 'equipment') delete fields.dailyRateTk;
      Object.assign(listing, fields);
      if (fields.district) {
        listing.district = resolveDistrict(fields.district)?.canonical ?? fields.district;
      }
      if (media !== undefined) {
        listing.media = await resolveStoredMedia(validatePhoto(media));
      }
      // Re-check the type minimums against the merged listing.
      const check = createListingSchema.safeParse({
        type: listing.type,
        title: listing.title,
        district: listing.district,
        phone: listing.phone,
        description: listing.description,
        products: listing.products.map((p) => ({
          name: p.name,
          priceTk: p.priceTk,
          unit: p.unit,
        })),
        crop: listing.crop,
        quantity: listing.quantity,
        quantityUnit: listing.quantityUnit,
        expectedPriceTk: listing.expectedPriceTk,
        dailyRateTk: listing.dailyRateTk,
      });
      if (!check.success) {
        throw new AppError('Listing is missing required fields for its type', 400, 'VALIDATION_ERROR');
      }
      listing.status = 'pending';
      await listing.save();
      await invalidateListCache(listing);
      // A district move must also drop the OLD district's cached list,
      // which still contained this (now pending) listing.
      if (previousDistrict !== listing.district) {
        await invalidateListCache({ type: listing.type, district: previousDistrict });
      }
      res.json({ success: true, data: await serializeListing(listing) });
    } catch (error) {
      next(error);
    }
  },
);

// DELETE /listings/:id — owner, or admin (moderation removal).
router.delete(
  '/listings/:id',
  authenticate,
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const listing = await findListingOr404(req.params.id);
      if (ownerIdOf(listing) !== req.user!.id && req.user!.role !== 'admin') {
        throw new AppError('Only the listing owner or an admin can delete this listing', 403, 'FORBIDDEN');
      }
      await MarketplaceRequest.deleteMany({ listing: listing.id });
      await listing.deleteOne();
      await invalidateListCache(listing);
      res.json({ success: true, message: 'Listing deleted' });
    } catch (error) {
      next(error);
    }
  },
);

// PATCH /listings/:id/moderation — admin approve/hide.
router.patch(
  '/listings/:id/moderation',
  authenticate,
  roleGuard('admin'),
  validateObjectId('id'),
  validate({ body: moderationSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const listing = await findListingOr404(req.params.id);
      listing.status = (req.body as z.infer<typeof moderationSchema>).status;
      await listing.save();
      await invalidateListCache(listing);
      res.json({ success: true, data: await serializeListing(listing) });
    } catch (error) {
      next(error);
    }
  },
);

// POST /listings/:id/requests — order / buyer-interest / booking message
// record to the listing owner. No payment. Notifies the owner via SSE
// (user-scoped) + signed webhook dispatch (env-gated), fire-and-forget.
router.post(
  '/listings/:id/requests',
  authenticate,
  validateObjectId('id'),
  marketplaceWriteRateLimiter,
  validate({ body: createRequestSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const listing = await findListingOr404(req.params.id);
      if (listing.status !== 'approved') {
        throw new AppError('This listing is not open for requests', 409, 'LISTING_NOT_OPEN');
      }
      const ownerId = ownerIdOf(listing);
      if (ownerId === req.user!.id) {
        throw new AppError('You cannot send a request to your own listing', 400, 'OWN_LISTING');
      }
      const input = req.body as z.infer<typeof createRequestSchema>;
      const kind = requestKindForType(listing.type);
      const request = await MarketplaceRequest.create({
        listing: listing.id,
        toUser: ownerId,
        fromUser: req.user!.id,
        kind,
        message: input.message,
        contactPhone: input.contactPhone,
        status: 'new',
      });
      await request.populate([
        { path: 'listing', select: 'title type district' },
        { path: 'fromUser', select: 'name district' },
      ]);

      const payload = {
        requestId: request.id,
        listingId: listing.id,
        listingType: listing.type,
        listingTitle: listing.title,
        kind,
        district: listing.district,
        fromName: req.user!.name,
      };
      publishLiveEvent({
        type: 'marketplace.request.created',
        userId: ownerId,
        payload,
      });
      void dispatchWebhookEvent('marketplace.request.created', payload).catch(() => undefined);

      res.status(201).json({ success: true, data: request.toJSON() });
    } catch (error) {
      next(error);
    }
  },
);

// GET /requests?box=inbox|sent — requests received on my listings, or
// requests I sent.
router.get(
  '/requests',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const box = req.query.box === 'sent' ? 'sent' : 'inbox';
      const filter = box === 'sent' ? { fromUser: req.user!.id } : { toUser: req.user!.id };
      const requests = await MarketplaceRequest.find(filter)
        .sort({ createdAt: -1 })
        .limit(200)
        .populate([
          { path: 'listing', select: 'title type district' },
          { path: 'fromUser', select: 'name district' },
          { path: 'toUser', select: 'name district' },
        ]);
      res.json({ success: true, data: requests.map((r) => r.toJSON()) });
    } catch (error) {
      next(error);
    }
  },
);

// PATCH /requests/:id — the recipient marks a request done (or back to new).
router.patch(
  '/requests/:id',
  authenticate,
  validateObjectId('id'),
  validate({ body: updateRequestSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const request = await MarketplaceRequest.findById(req.params.id);
      if (!request) throw new AppError('Request not found', 404, 'NOT_FOUND');
      if (String(request.toUser) !== req.user!.id) {
        throw new AppError('Only the request recipient can update it', 403, 'FORBIDDEN');
      }
      request.status = (req.body as z.infer<typeof updateRequestSchema>).status;
      await request.save();
      await request.populate([
        { path: 'listing', select: 'title type district' },
        { path: 'fromUser', select: 'name district' },
      ]);
      res.json({ success: true, data: request.toJSON() });
    } catch (error) {
      next(error);
    }
  },
);

export const marketplaceRoutes = router;
