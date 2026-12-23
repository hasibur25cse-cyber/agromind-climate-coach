import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { User } from '../models/User.js';
import { Farm } from '../models/Farm.js';
import { RiskSnapshot } from '../models/RiskSnapshot.js';
import { AdviceRecord } from '../models/AdviceRecord.js';
import { AdviceFeedback } from '../models/AdviceFeedback.js';
import { BacktestRun } from '../models/BacktestRun.js';
import { AuditLog } from '../models/AuditLog.js';
import { LedgerEntry } from '../models/LedgerEntry.js';
import { CropCareLog } from '../models/CropCareLog.js';
import { FarmerNote } from '../models/FarmerNote.js';
import { OfficerNote } from '../models/OfficerNote.js';
import { OfficerMessage } from '../models/OfficerMessage.js';
import { CommunityPost } from '../models/CommunityPost.js';
import { CommunityComment } from '../models/CommunityComment.js';
import { CoopGroup } from '../models/CoopGroup.js';
import { MarketplaceListing, MarketplaceRequest } from '../models/Marketplace.js';
import { PushSubscription } from '../models/PushSubscription.js';
import { RotationPlan } from '../models/RotationPlan.js';
import { RotationEvaluation } from '../models/RotationEvaluation.js';
import { SupportReport } from '../models/SupportReport.js';
import { Webhook, WebhookDelivery } from '../models/Webhook.js';
import { SavedItem } from '../models/SavedItem.js';
import { MarketWatch } from '../models/MarketWatch.js';
import { AssistantFeedback } from '../models/AssistantFeedback.js';
import { ClientErrorReport } from '../models/ClientErrorReport.js';
import { CommunityPostReport } from '../models/CommunityPostReport.js';
import { Notification } from '../models/Notification.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { deleteAccountRateLimiter, userWriteRateLimiter } from '../middleware/rateLimiter.js';
import { AppError } from '../middleware/AppError.js';
import { resolveDistrict } from '../services/districtScope.js';
import { logger } from '../config/logger.js';
import { env } from '../config/env.js';

const router = Router();

/**
 * Every user-owned collection (audit track E): export and account
 * deletion previously covered only profile/farms/risk/advice/feedback/
 * backtests, while the settings UI promised "all your data" — the
 * financial ledger, community posts, marketplace listings/requests
 * (with phone numbers), officer messages, notes, care logs, push
 * subscriptions and more survived account deletion and were missing
 * from the export. Both endpoints now walk the same ownership map.
 * AuditLog rows are retained (actor id only) for accountability.
 */
function toJsonAll(docs: Array<{ toJSON: () => unknown }>): unknown[] {
  return docs.map((doc) => doc.toJSON());
}

/** Strip credential material that must never leave in an export file. */
function withoutSecrets(docs: Array<{ toJSON: () => unknown }>, fields: string[]): unknown[] {
  return docs.map((doc) => {
    const json = { ...(doc.toJSON() as Record<string, unknown>) };
    for (const field of fields) delete json[field];
    return json;
  });
}

// PATCH /api/me — profile edit (name, phone, district).
// Email is NOT editable (it is the login identity; there is no email
// verification flow to confirm a new address), and role/language/consent
// are not editable here either — the strict schema rejects any other key
// instead of silently ignoring it. District must resolve against the
// 64-district list (English, Bangla or legacy spelling) and is stored
// canonical, so officer matching (districtScope) picks the change up
// immediately. Empty phone/district clears the field, except officers
// must keep a district (it defines their area).
const profileUpdateSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100).optional(),
    phone: z
      .string()
      .trim()
      .max(30)
      .refine((value) => value === '' || /^[+\d][\d\s-]{5,29}$/.test(value), {
        message: 'Please enter a valid phone number',
      })
      .optional(),
    district: z.string().trim().max(100).optional(),
  })
  .strict()
  .refine(
    (body) => body.name !== undefined || body.phone !== undefined || body.district !== undefined,
    { message: 'Provide at least one of: name, phone, district' },
  );

router.patch(
  '/',
  authenticate,
  userWriteRateLimiter,
  validate({ body: profileUpdateSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = req.body as z.infer<typeof profileUpdateSchema>;
      const set: Record<string, unknown> = {};
      const unset: Record<string, 1> = {};

      if (body.name !== undefined) set.name = body.name;
      if (body.phone !== undefined) {
        if (body.phone === '') unset.phone = 1;
        else set.phone = body.phone;
      }
      if (body.district !== undefined) {
        if (body.district === '') {
          if (req.user!.role === 'officer') {
            throw new AppError(
              'Officers must keep a district — it defines your area',
              400,
              'DISTRICT_REQUIRED',
            );
          }
          unset.district = 1;
        } else {
          const resolved = resolveDistrict(body.district);
          if (!resolved?.matched) {
            throw new AppError(
              'District must be selected from the district list',
              400,
              'INVALID_DISTRICT',
            );
          }
          if (
            req.user!.role === 'officer' &&
            req.user!.officerApproved &&
            resolved.canonical !== resolveDistrict(req.user!.district)?.canonical
          ) {
            throw new AppError(
              'Approved officers cannot change their district — ask an admin',
              403,
              'DISTRICT_CHANGE_REQUIRES_ADMIN',
            );
          }
          set.district = resolved.canonical;
        }
      }

      const update: Record<string, unknown> = {};
      if (Object.keys(set).length) update.$set = set;
      if (Object.keys(unset).length) update.$unset = unset;
      // Targeted update, NOT save(): legacy account shapes must not fail
      // a profile edit by re-validating the whole document.
      const updated = await User.findByIdAndUpdate(req.user!.id, update, { new: true });
      if (!updated) {
        throw new AppError('User not found', 404, 'NOT_FOUND');
      }

      try {
        await AuditLog.create({
          actor: req.user!.id,
          action: 'profile_update',
          entity: 'user',
          entityId: req.user!.id,
          // Field names only — no phone/name values in the audit log.
          meta: { fields: [...Object.keys(set), ...Object.keys(unset)] },
        });
      } catch (error) {
        logger.error({ err: error }, 'Profile-update audit log write failed');
      }

      res.status(200).json({
        success: true,
        data: { user: updated.toJSON() },
        message: 'Profile updated',
      });
    } catch (error) {
      next(error);
    }
  },
);

// GET /api/me/data-export
// Rule 6: Complete data sovereignty and export capability
router.get(
  '/data-export',
  authenticate,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.id;

      await AuditLog.create({
        actor: userId,
        action: 'data_export',
        entity: 'user',
        entityId: userId,
      });

      const [user, farms, feedback, communityPosts, marketplaceListings] = await Promise.all([
        User.findById(userId),
        Farm.find({ owner: userId }),
        AdviceFeedback.find({ farmer: userId }),
        CommunityPost.find({ author: userId }),
        MarketplaceListing.find({ owner: userId }),
      ]);
      const farmIds = farms.map((f) => f._id);
      const postIds = communityPosts.map((p) => p._id);
      const listingIds = marketplaceListings.map((l) => l._id);

      const [
        riskSnapshots,
        adviceRecords,
        backtests,
        ledgerEntries,
        cropCareLogs,
        farmerNotes,
        officerNotes,
        officerMessages,
        communityComments,
        marketplaceRequests,
        coopGroups,
        rotationPlans,
        rotationEvaluations,
        supportReports,
        pushSubscriptions,
        webhooks,
        savedItems,
        marketWatches,
        assistantFeedback,
        clientErrorReports,
        communityPostReports,
        notifications,
      ] = await Promise.all([
        RiskSnapshot.find({ farm: { $in: farmIds } }),
        AdviceRecord.find({ farm: { $in: farmIds } }),
        BacktestRun.find({ farm: { $in: farmIds } }),
        LedgerEntry.find({ farm: { $in: farmIds } }),
        CropCareLog.find({ $or: [{ farm: { $in: farmIds } }, { author: userId }] }),
        FarmerNote.find({ $or: [{ farm: { $in: farmIds } }, { author: userId }] }),
        OfficerNote.find({ author: userId }),
        OfficerMessage.find({
          $or: [{ farm: { $in: farmIds } }, { farmer: userId }, { officer: userId }],
        }),
        CommunityComment.find({ $or: [{ author: userId }, { post: { $in: postIds } }] }),
        MarketplaceRequest.find({
          $or: [{ fromUser: userId }, { toUser: userId }, { listing: { $in: listingIds } }],
        }),
        CoopGroup.find({ members: userId }),
        RotationPlan.find({ farm: { $in: farmIds } }),
        RotationEvaluation.find({ farm: { $in: farmIds } }),
        SupportReport.find({ user: userId }),
        PushSubscription.find({ user: userId }),
        Webhook.find({ owner: userId }),
        SavedItem.find({ user: userId }),
        MarketWatch.find({ user: userId }),
        AssistantFeedback.find({ user: userId }),
        ClientErrorReport.find({ user: userId }),
        CommunityPostReport.find({ reporter: userId }),
        Notification.find({ audience: 'user', userId }),
      ]);

      res.status(200).json({
        success: true,
        exportTimestamp: new Date().toISOString(),
        user: user?.toJSON(),
        farms: toJsonAll(farms),
        riskSnapshots: toJsonAll(riskSnapshots),
        adviceRecords: toJsonAll(adviceRecords),
        feedback: toJsonAll(feedback),
        backtests: toJsonAll(backtests),
        ledgerEntries: toJsonAll(ledgerEntries),
        cropCareLogs: toJsonAll(cropCareLogs),
        farmerNotes: toJsonAll(farmerNotes),
        officerNotes: toJsonAll(officerNotes),
        officerMessages: toJsonAll(officerMessages),
        communityPosts: toJsonAll(communityPosts),
        communityComments: toJsonAll(communityComments),
        marketplaceListings: toJsonAll(marketplaceListings),
        marketplaceRequests: toJsonAll(marketplaceRequests),
        coopGroups: toJsonAll(coopGroups),
        rotationPlans: toJsonAll(rotationPlans),
        rotationEvaluations: toJsonAll(rotationEvaluations),
        supportReports: toJsonAll(supportReports),
        // Endpoint only: push keys and webhook secrets are credentials,
        // not data the export file should carry.
        pushSubscriptions: withoutSecrets(pushSubscriptions, ['keys']),
        webhooks: withoutSecrets(webhooks, ['secret']),
        savedItems: toJsonAll(savedItems),
        marketWatches: toJsonAll(marketWatches),
        assistantFeedback: toJsonAll(assistantFeedback),
        clientErrorReports: toJsonAll(clientErrorReports),
        communityPostReports: toJsonAll(communityPostReports),
        notifications: toJsonAll(notifications),
      });
    } catch (error) {
      next(error);
    }
  },
);

// DELETE /api/me
// Rule 6: Full GDPR/sovereignty compliance - irrevocable cascade deletion
router.delete(
  '/',
  authenticate,
  deleteAccountRateLimiter,
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.id;
      const password = (req.body as { password?: unknown } | undefined)?.password;
      if (typeof password !== 'string' || !password || password.length > 1024) throw new AppError('Password confirmation is required to delete your account',400,'PASSWORD_REQUIRED');
      const account = await User.findById(userId).select('+passwordHash');
      if (!account || !(await account.comparePassword(password))) throw new AppError('Password is incorrect',400,'WRONG_PASSWORD');

      const [farms, communityPosts, marketplaceListings, webhooks] = await Promise.all([
        Farm.find({ owner: userId }),
        CommunityPost.find({ author: userId }),
        MarketplaceListing.find({ owner: userId }),
        Webhook.find({ owner: userId }),
      ]);
      const farmIds = farms.map((f) => f._id);
      const postIds = communityPosts.map((p) => p._id);
      const listingIds = marketplaceListings.map((l) => l._id);
      const webhookIds = webhooks.map((w) => w._id);

      const results = await Promise.all([
        AdviceFeedback.deleteMany({ farmer: userId }),
        AdviceRecord.deleteMany({ farm: { $in: farmIds } }),
        RiskSnapshot.deleteMany({ farm: { $in: farmIds } }),
        BacktestRun.deleteMany({ farm: { $in: farmIds } }),
        LedgerEntry.deleteMany({ farm: { $in: farmIds } }),
        CropCareLog.deleteMany({ $or: [{ farm: { $in: farmIds } }, { author: userId }] }),
        FarmerNote.deleteMany({ $or: [{ farm: { $in: farmIds } }, { author: userId }] }),
        OfficerNote.deleteMany({ $or: [{ farm: { $in: farmIds } }, { author: userId }] }),
        OfficerMessage.deleteMany({
          $or: [{ farm: { $in: farmIds } }, { farmer: userId }, { officer: userId }],
        }),
        CommunityComment.deleteMany({
          $or: [{ author: userId }, { post: { $in: postIds } }],
        }),
        CommunityPost.deleteMany({ author: userId }),
        MarketplaceRequest.deleteMany({
          $or: [{ fromUser: userId }, { toUser: userId }, { listing: { $in: listingIds } }],
        }),
        MarketplaceListing.deleteMany({ owner: userId }),
        PushSubscription.deleteMany({ user: userId }),
        RotationEvaluation.deleteMany({ farm: { $in: farmIds } }),
        RotationPlan.deleteMany({ farm: { $in: farmIds } }),
        SupportReport.deleteMany({ user: userId }),
        WebhookDelivery.deleteMany({ webhook: { $in: webhookIds } }),
        Webhook.deleteMany({ owner: userId }),
        // Groups the user created are removed; in other groups only the
        // membership goes, so remaining members keep their group.
        CoopGroup.deleteMany({ creator: userId }),
        CoopGroup.updateMany({ members: userId }, { $pull: { members: userId } }),
        // Detach the deleted officer/admin from other people's records.
        Farm.updateMany({ assignedOfficer: userId }, { $unset: { assignedOfficer: 1 } }),
        CommunityPost.updateMany(
          { pinnedBy: userId },
          { $set: { pinned: false, pinnedBy: null, pinnedAt: null } },
        ),
        SupportReport.updateMany({ handledBy: userId }, { $set: { handledBy: null } }),
        SavedItem.deleteMany({ user: userId }),
        MarketWatch.deleteMany({ user: userId }),
        AssistantFeedback.deleteMany({ user: userId }),
        ClientErrorReport.deleteMany({ user: userId }),
        CommunityPostReport.deleteMany({ reporter: userId }),
        Notification.deleteMany({ audience: 'user', userId }),
        Notification.updateMany({ readBy: userId }, { $pull: { readBy: userId } }),
        Farm.deleteMany({ owner: userId }),
        User.findByIdAndDelete(userId),
      ]);
      const [
        feedbackRes, adviceRes, riskRes, backtestRes, ledgerRes, careLogRes,
        farmerNoteRes, officerNoteRes, messageRes, commentRes, postRes,
        marketplaceRequestRes, marketplaceListingRes, pushRes,
        rotationEvaluationRes, rotationPlanRes, supportRes,
        webhookDeliveryRes, webhookRes, coopGroupRes,
      ] = results;
      const farmRes = results[results.length - 2] as { deletedCount: number };
      const userRes = results[results.length - 1];

      await AuditLog.create({
        actor: userId,
        action: 'account_delete',
        entity: 'user',
        entityId: userId,
      });

      // Match the attributes the cookie was set with (auth.routes.ts):
      // production uses SameSite=None + Secure for the cross-origin
      // Vercel<->Render deployment, so clearing with 'lax' may not
      // remove the cookie the browser actually holds.
      res.clearCookie('token', {
        httpOnly: true,
        secure: env.NODE_ENV === 'production',
        sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax',
      });

      res.status(200).json({
        success: true,
        message:
          'User account and all associated farm, ledger, community, marketplace, message and record data have been permanently deleted.',
        deletedCounts: {
          user: userRes ? 1 : 0,
          farms: farmRes.deletedCount,
          risks: riskRes.deletedCount,
          advice: adviceRes.deletedCount,
          feedback: feedbackRes.deletedCount,
          backtests: backtestRes.deletedCount,
          ledgerEntries: ledgerRes.deletedCount,
          cropCareLogs: careLogRes.deletedCount,
          farmerNotes: farmerNoteRes.deletedCount,
          officerNotes: officerNoteRes.deletedCount,
          officerMessages: messageRes.deletedCount,
          communityPosts: postRes.deletedCount,
          communityComments: commentRes.deletedCount,
          marketplaceListings: marketplaceListingRes.deletedCount,
          marketplaceRequests: marketplaceRequestRes.deletedCount,
          pushSubscriptions: pushRes.deletedCount,
          rotationPlans: rotationPlanRes.deletedCount,
          rotationEvaluations: rotationEvaluationRes.deletedCount,
          supportReports: supportRes.deletedCount,
          webhooks: webhookRes.deletedCount,
          webhookDeliveries: webhookDeliveryRes.deletedCount,
          coopGroups: coopGroupRes.deletedCount,
          savedItems: (results[results.length - 9] as { deletedCount: number }).deletedCount,
          marketWatches: (results[results.length - 8] as { deletedCount: number }).deletedCount,
          assistantFeedback: (results[results.length - 7] as { deletedCount: number }).deletedCount,
          clientErrorReports: (results[results.length - 6] as { deletedCount: number }).deletedCount,
          communityPostReports: (results[results.length - 5] as { deletedCount: number }).deletedCount,
          notifications: (results[results.length - 4] as { deletedCount: number }).deletedCount,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

export const meRoutes = router;
