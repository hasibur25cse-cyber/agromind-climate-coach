import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import { RiskSnapshot } from '../src/models/RiskSnapshot.js';
import { AdviceRecord } from '../src/models/AdviceRecord.js';
import { AdviceFeedback } from '../src/models/AdviceFeedback.js';
import { BacktestRun } from '../src/models/BacktestRun.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { LedgerEntry } from '../src/models/LedgerEntry.js';
import { CropCareLog } from '../src/models/CropCareLog.js';
import { FarmerNote } from '../src/models/FarmerNote.js';
import { OfficerNote } from '../src/models/OfficerNote.js';
import { OfficerMessage } from '../src/models/OfficerMessage.js';
import { CommunityPost } from '../src/models/CommunityPost.js';
import { CommunityComment } from '../src/models/CommunityComment.js';
import { CoopGroup } from '../src/models/CoopGroup.js';
import { MarketplaceListing, MarketplaceRequest } from '../src/models/Marketplace.js';
import { PushSubscription } from '../src/models/PushSubscription.js';
import { RotationPlan } from '../src/models/RotationPlan.js';
import { RotationEvaluation } from '../src/models/RotationEvaluation.js';
import { SupportReport } from '../src/models/SupportReport.js';
import { Webhook, WebhookDelivery } from '../src/models/Webhook.js';
import { SavedItem } from '../src/models/SavedItem.js';
import { MarketWatch } from '../src/models/MarketWatch.js';
import { AssistantFeedback } from '../src/models/AssistantFeedback.js';
import { ClientErrorReport } from '../src/models/ClientErrorReport.js';
import { CommunityPostReport } from '../src/models/CommunityPostReport.js';
import { Notification } from '../src/models/Notification.js';
import { env } from '../src/config/env.js';

const USER_ID = '65f1a2b3c4d5e6f7a8b9c0d1';
const FARM_ID = '65f1a2b3c4d5e6f7a8b9c0f1';

function doc(id: string, extra: Record<string, unknown> = {}) {
  return { _id: id, id, ...extra, toJSON: () => ({ id, ...extra }) };
}

/** Every user-owned model, so a new collection cannot silently escape. */
const ownedModels = [
  RiskSnapshot, AdviceRecord, BacktestRun, LedgerEntry, CropCareLog,
  FarmerNote, OfficerNote, OfficerMessage, CommunityComment,
  MarketplaceRequest, CoopGroup, RotationPlan, RotationEvaluation,
  SupportReport, PushSubscription, SavedItem, MarketWatch,
  AssistantFeedback, ClientErrorReport, CommunityPostReport, Notification,
] as const;

describe('Farmer Data Sovereignty Endpoints (/api/me) - Rule 6', () => {
  const farmerUser = {
    id: USER_ID,
    role: 'farmer',
    email: 'farmer@agromind.local',
    name: 'Farmer Rahim',
    toJSON: () => ({ id: USER_ID, name: 'Farmer Rahim', email: 'farmer@agromind.local' }),
  };
  const farmerToken = jwt.sign(
    { userId: farmerUser.id, role: farmerUser.role, email: farmerUser.email },
    env.JWT_SECRET,
  );

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(AuditLog, 'create').mockResolvedValue({} as never);
    // Auth middleware loads the user on every request.
    const withSelect = { ...farmerUser, comparePassword: async (pw: string) => pw === 'correct-password', select: () => Promise.resolve({ ...farmerUser, comparePassword: async (pw: string) => pw === 'correct-password' }) };
    vi.spyOn(User, 'findById').mockReturnValue(withSelect as never);
  });

  describe('GET /api/me/data-export', () => {
    it('rejects unauthenticated request with 401', async () => {
      const res = await request(app).get('/api/me/data-export');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('exports ALL user-owned collections, without credential material', async () => {
      vi.spyOn(Farm, 'find').mockResolvedValue([doc(FARM_ID, { name: 'My Bogra Farm' })] as never);
      vi.spyOn(AdviceFeedback, 'find').mockResolvedValue([doc('fb1', { followed: 'yes' })] as never);
      vi.spyOn(CommunityPost, 'find').mockResolvedValue([doc('post1', { text: 'hello' })] as never);
      vi.spyOn(MarketplaceListing, 'find').mockResolvedValue([doc('list1', { title: 'Rice' })] as never);
      vi.spyOn(Webhook, 'find').mockResolvedValue([
        doc('wh1', { url: 'https://example.com/hook', secret: 'do-not-export' }),
      ] as never);
      for (const model of ownedModels) {
        vi.spyOn(model, 'find').mockResolvedValue([doc(`${model.modelName}-1`)] as never);
      }
      // Push subscription carries keys in toJSON; they must be stripped.
      vi.spyOn(PushSubscription, 'find').mockResolvedValue([
        doc('push1', { endpoint: 'https://push.example/1', keys: { p256dh: 'x', auth: 'y' } }),
      ] as never);

      const res = await request(app)
        .get('/api/me/data-export')
        .set('Authorization', `Bearer ${farmerToken}`).send({ password: 'correct-password' });

      expect(res.status).toBe(200);
      expect(res.body.user.email).toBe(farmerUser.email);
      for (const key of [
        'farms', 'riskSnapshots', 'adviceRecords', 'feedback', 'backtests',
        'ledgerEntries', 'cropCareLogs', 'farmerNotes', 'officerNotes',
        'officerMessages', 'communityPosts', 'communityComments',
        'marketplaceListings', 'marketplaceRequests', 'coopGroups',
        'rotationPlans', 'rotationEvaluations', 'supportReports',
        'pushSubscriptions', 'webhooks', 'savedItems', 'marketWatches',
        'assistantFeedback', 'clientErrorReports', 'communityPostReports',
        'notifications',
      ]) {
        expect(res.body[key], key).toHaveLength(1);
      }
      expect(res.body.pushSubscriptions[0].keys).toBeUndefined();
      expect(res.body.webhooks[0].secret).toBeUndefined();
      expect(JSON.stringify(res.body)).not.toContain('do-not-export');
    });
  });

  describe('DELETE /api/me', () => {
    it('rejects deletion without correct password', async () => {
      const res = await request(app).delete('/api/me').set('Authorization', `Bearer ${farmerToken}`).send({ password: 'wrong' });
      expect(res.status).toBe(400);
    });
    it('irrevocably cascades deletion across every user-owned collection', async () => {
      vi.spyOn(Farm, 'find').mockResolvedValue([doc(FARM_ID)] as never);
      vi.spyOn(CommunityPost, 'find').mockResolvedValue([doc('post1')] as never);
      vi.spyOn(MarketplaceListing, 'find').mockResolvedValue([doc('list1')] as never);
      vi.spyOn(Webhook, 'find').mockResolvedValue([doc('wh1')] as never);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const deleteSpies = new Map<string, any>();
      const allDeleteModels = [
        AdviceFeedback, AdviceRecord, RiskSnapshot, BacktestRun, LedgerEntry,
        CropCareLog, FarmerNote, OfficerNote, OfficerMessage, CommunityComment,
        CommunityPost, MarketplaceRequest, MarketplaceListing, PushSubscription,
        RotationEvaluation, RotationPlan, SupportReport, WebhookDelivery,
        Webhook, CoopGroup, Farm, SavedItem, MarketWatch, AssistantFeedback,
        ClientErrorReport, CommunityPostReport, Notification,
      ] as const;
      for (const model of allDeleteModels) {
        deleteSpies.set(
          model.modelName,
          vi.spyOn(model, 'deleteMany').mockResolvedValue({ deletedCount: 1 } as never),
        );
      }
      const coopUpdate = vi.spyOn(CoopGroup, 'updateMany').mockResolvedValue({} as never);
      const farmUpdate = vi.spyOn(Farm, 'updateMany').mockResolvedValue({} as never);
      const postUpdate = vi.spyOn(CommunityPost, 'updateMany').mockResolvedValue({} as never);
      const supportUpdate = vi.spyOn(SupportReport, 'updateMany').mockResolvedValue({} as never);
      const notificationUpdate = vi.spyOn(Notification, 'updateMany').mockResolvedValue({} as never);
      const deleteUserSpy = vi
        .spyOn(User, 'findByIdAndDelete')
        .mockResolvedValue(farmerUser as never);

      const res = await request(app)
        .delete('/api/me')
        .set('Authorization', `Bearer ${farmerToken}`).send({ password: 'correct-password' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      for (const [name, spy] of deleteSpies) {
        expect(spy, name).toHaveBeenCalled();
      }
      // Ownership scoping spot-checks (financial + phone-bearing records).
      expect(deleteSpies.get('LedgerEntry')).toHaveBeenCalledWith({ farm: { $in: [FARM_ID] } });
      expect(deleteSpies.get('MarketplaceRequest')).toHaveBeenCalledWith({
        $or: [{ fromUser: USER_ID }, { toUser: USER_ID }, { listing: { $in: ['list1'] } }],
      });
      expect(deleteSpies.get('PushSubscription')).toHaveBeenCalledWith({ user: USER_ID });
      expect(coopUpdate).toHaveBeenCalledWith(
        { members: USER_ID },
        { $pull: { members: USER_ID } },
      );
      expect(farmUpdate).toHaveBeenCalled();
      expect(postUpdate).toHaveBeenCalled();
      expect(supportUpdate).toHaveBeenCalled();
      expect(deleteUserSpy).toHaveBeenCalledWith(USER_ID);
      expect(res.body.deletedCounts).toMatchObject({
        user: 1,
        farms: 1,
        ledgerEntries: 1,
        communityPosts: 1,
        marketplaceListings: 1,
        pushSubscriptions: 1,
      });
      expect(notificationUpdate).toHaveBeenCalledWith(
        { readBy: USER_ID },
        { $pull: { readBy: USER_ID } },
      );
      expect(res.headers['set-cookie'][0]).toContain('token=;');
    });
  });
});
