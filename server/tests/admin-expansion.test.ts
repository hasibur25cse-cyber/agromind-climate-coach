import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import { RiskSnapshot } from '../src/models/RiskSnapshot.js';
import { AdviceRecord } from '../src/models/AdviceRecord.js';
import { CropCareLog } from '../src/models/CropCareLog.js';
import { OfficerMessage } from '../src/models/OfficerMessage.js';
import { SupportReport } from '../src/models/SupportReport.js';
import { CommunityPost } from '../src/models/CommunityPost.js';
import { CommunityComment } from '../src/models/CommunityComment.js';
import { env } from '../src/config/env.js';

let mongoServer: MongoMemoryServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongoServer.getUri();
  await mongoose.connect(mongoServer.getUri());
}, 300000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase();
  }
});

interface TestUser {
  token: string;
  id: string;
}

async function createUser(
  role: 'farmer' | 'officer' | 'admin',
  overrides: Record<string, unknown> = {},
): Promise<TestUser> {
  const user = await User.create({
    name: `${role} user`,
    email: `${role}-${Math.random().toString(36).slice(2, 8)}@example.com`,
    passwordHash: 'not-a-real-hash',
    role,
    language: 'bn',
    district: 'Dhaka',
    consent: { dataProcessing: true },
    ...overrides,
  });
  const token = jwt.sign(
    { userId: user.id, role: user.role, email: user.email },
    env.JWT_SECRET,
  );
  return { token, id: user.id };
}

async function createFarm(ownerId: string, overrides: Record<string, unknown> = {}) {
  return Farm.create({
    owner: ownerId,
    name: 'Test Farm',
    location: { type: 'Point', coordinates: [90.4125, 23.8103] },
    district: 'Dhaka',
    upazila: 'Savar',
    sizeInDecimal: 120,
    crop: { name: 'Rice', stage: 'vegetative' },
    ...overrides,
  });
}

async function createAdvice(farmId: string, escalated: boolean) {
  const snapshot = await RiskSnapshot.create({
    farm: farmId,
    riskType: 'heat',
    level: 'high',
    score: 82,
    explanation: 'তাপপ্রবাহের ঝুঁকি বেশি',
    inputs: { maxTemp: 39 },
    ruleVersion: 'v1',
    confidence: 'high',
  });
  return AdviceRecord.create({
    farm: farmId,
    riskSnapshot: snapshot._id,
    language: 'bn',
    actions: [{ text: 'সেচ দিন' }],
    whyThisAdvice: 'তাপমাত্রা বেশি',
    confidence: 'high',
    escalatedToOfficer: escalated,
  });
}

describe('Admin expansion endpoints (Phase E)', () => {
  it('rejects farmer and officer roles with 403 and anonymous with 401', async () => {
    const farmer = await createUser('farmer');
    const officer = await createUser('officer', { officerApproved: true });

    const farmerRes = await request(app)
      .get('/api/admin/farms')
      .set('Authorization', `Bearer ${farmer.token}`);
    expect(farmerRes.status).toBe(403);

    const officerRes = await request(app)
      .get('/api/admin/advice')
      .set('Authorization', `Bearer ${officer.token}`);
    expect(officerRes.status).toBe(403);

    const anonRes = await request(app).get('/api/admin/farms');
    expect(anonRes.status).toBe(401);
  });

  it('lists farms with owner context and supports search + district filters', async () => {
    const admin = await createUser('admin');
    const farmer = await createUser('farmer', { name: 'Rahim Uddin' });
    const other = await createUser('farmer', { name: 'Karim Sheikh' });
    await createFarm(farmer.id);
    await createFarm(other.id, { district: 'Khulna', upazila: 'Dumuria' });

    const all = await request(app)
      .get('/api/admin/farms')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(all.status).toBe(200);
    expect(all.body.pagination.total).toBe(2);
    const rahimFarm = all.body.data.find(
      (farm: { owner: { id: string } }) => farm.owner?.id === farmer.id,
    );
    expect(rahimFarm.owner.name).toBe('Rahim Uddin');
    expect(rahimFarm.district).toBe('Dhaka');

    const searched = await request(app)
      .get('/api/admin/farms?search=Rahim')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(searched.body.pagination.total).toBe(1);
    expect(searched.body.data[0].owner.id).toBe(farmer.id);

    const byDistrict = await request(app)
      .get('/api/admin/farms?district=Khulna')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(byDistrict.body.pagination.total).toBe(1);
    expect(byDistrict.body.data[0].district).toBe('Khulna');
  });

  it('returns farm detail with care-history summary, advice count and latest risks', async () => {
    const admin = await createUser('admin');
    const farmer = await createUser('farmer');
    const farm = await createFarm(farmer.id);
    await createAdvice(farm.id, true);
    await CropCareLog.create({
      farm: farm._id,
      cropId: new mongoose.Types.ObjectId(),
      cropName: 'Rice',
      author: farmer.id,
      type: 'fertilizer',
      date: new Date(),
      note: 'Applied urea',
    });

    const res = await request(app)
      .get(`/api/admin/farms/${farm.id}`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.farm.id).toBe(farm.id);
    expect(res.body.data.farm.owner.id).toBe(farmer.id);
    expect(res.body.data.careSummary.total).toBe(1);
    expect(res.body.data.careSummary.byType.fertilizer).toBe(1);
    expect(res.body.data.careSummary.recent[0].cropName).toBe('Rice');
    expect(res.body.data.adviceCount).toBe(1);
    expect(res.body.data.latestRisks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ riskType: 'heat', level: 'high' }),
      ]),
    );

    const missing = await request(app)
      .get(`/api/admin/farms/${new mongoose.Types.ObjectId().toString()}`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(missing.status).toBe(404);
  });

  it('returns a user overview with farms and counts', async () => {
    const admin = await createUser('admin');
    const farmer = await createUser('farmer');
    const farm = await createFarm(farmer.id);
    await createAdvice(farm.id, false);
    await OfficerMessage.create({
      farm: farm._id,
      farmer: farmer.id,
      senderRole: 'farmer',
      body: 'Help needed',
    });

    const res = await request(app)
      .get(`/api/admin/users/${farmer.id}/overview`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.user.id).toBe(farmer.id);
    expect(res.body.data.farms).toHaveLength(1);
    expect(res.body.data.counts).toMatchObject({ farms: 1, advice: 1, messages: 1 });
  });

  it('browses advice records with farm/farmer context and the escalated filter', async () => {
    const admin = await createUser('admin');
    const farmer = await createUser('farmer', { name: 'Advice Farmer' });
    const farm = await createFarm(farmer.id);
    await createAdvice(farm.id, true);
    await createAdvice(farm.id, false);

    const all = await request(app)
      .get('/api/admin/advice')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(all.status).toBe(200);
    expect(all.body.pagination.total).toBe(2);
    expect(all.body.data[0].farm.name).toBe('Test Farm');
    expect(all.body.data[0].farm.owner.name).toBe('Advice Farmer');
    expect(all.body.data[0].riskSnapshot.riskType).toBe('heat');

    const escalated = await request(app)
      .get('/api/admin/advice?escalatedOnly=true')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(escalated.body.pagination.total).toBe(1);
    expect(escalated.body.data[0].escalatedToOfficer).toBe(true);
  });

  it('lists message threads and reads a full thread (read-only browser)', async () => {
    const admin = await createUser('admin');
    const farmer = await createUser('farmer', { name: 'Thread Farmer' });
    const officer = await createUser('officer', { officerApproved: true });
    const farm = await createFarm(farmer.id);
    await OfficerMessage.create({
      farm: farm._id,
      farmer: farmer.id,
      officer: officer.id,
      senderRole: 'farmer',
      body: 'My crop has spots',
    });
    await OfficerMessage.create({
      farm: farm._id,
      farmer: farmer.id,
      officer: officer.id,
      senderRole: 'officer',
      body: 'Please send a photo',
    });

    const threads = await request(app)
      .get('/api/admin/messages/threads')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(threads.status).toBe(200);
    expect(threads.body.pagination.total).toBe(1);
    expect(threads.body.data[0].messageCount).toBe(2);
    expect(threads.body.data[0].lastMessage.body).toBe('Please send a photo');
    expect(threads.body.data[0].farmer.name).toBe('Thread Farmer');

    const thread = await request(app)
      .get(`/api/admin/messages/threads/${farm.id}`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(thread.status).toBe(200);
    expect(thread.body.data.messages).toHaveLength(2);
    expect(thread.body.data.messages[0].senderName).toBe('Thread Farmer');
    expect(thread.body.data.messages[1].senderRole).toBe('officer');
  });

  it('runs the support inbox flow: file → list → status changes → stats', async () => {
    const admin = await createUser('admin');
    const farmer = await createUser('farmer', { name: 'Reporter' });

    const filed = await request(app)
      .post('/api/support/reports')
      .set('Authorization', `Bearer ${farmer.token}`)
      .send({ category: 'weather', message: 'Forecast looks wrong' });
    expect(filed.status).toBe(201);
    const reportId = filed.body.data.id as string;
    expect(filed.body.data.status).toBe('open');

    const list = await request(app)
      .get('/api/admin/support-reports?status=open')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(list.status).toBe(200);
    expect(list.body.pagination.total).toBe(1);
    expect(list.body.data[0].user.name).toBe('Reporter');

    const progress = await request(app)
      .patch(`/api/admin/support-reports/${reportId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'in_progress', adminNote: 'Checking with data team' });
    expect(progress.status).toBe(200);
    expect(progress.body.data.status).toBe('in_progress');
    expect(progress.body.data.handledBy).toBeTruthy();
    expect(progress.body.data.handledAt).toBeTruthy();

    const resolved = await request(app)
      .patch(`/api/admin/support-reports/${reportId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'resolved' });
    expect(resolved.status).toBe(200);
    expect(resolved.body.data.status).toBe('resolved');

    const stats = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(stats.body.data.support).toEqual({ open: 0, inProgress: 0, total: 1 });

    const stored = await SupportReport.findById(reportId).lean();
    expect(stored?.status).toBe('resolved');
  });

  it('protects the last admin and allows role changes otherwise', async () => {
    const admin = await createUser('admin');
    const farmer = await createUser('farmer');

    const demoteSelf = await request(app)
      .patch(`/api/admin/users/${admin.id}/role`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ role: 'farmer' });
    expect(demoteSelf.status).toBe(400);
    expect(demoteSelf.body.error.code).toBe('LAST_ADMIN');

    const secondAdmin = await createUser('admin', { name: 'Second Admin' });
    const demote = await request(app)
      .patch(`/api/admin/users/${secondAdmin.id}/role`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ role: 'farmer' });
    expect(demote.status).toBe(200);
    expect(demote.body.data.user.role).toBe('farmer');

    const promote = await request(app)
      .patch(`/api/admin/users/${farmer.id}/role`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ role: 'officer' });
    expect(promote.status).toBe(200);
    expect(promote.body.data.user.role).toBe('officer');
    expect(promote.body.data.user.officerApproved).toBe(false);
  });

  it('revokes officer approval and rejects revoke for non-officers', async () => {
    const admin = await createUser('admin');
    const officer = await createUser('officer', { officerApproved: true });
    const farmer = await createUser('farmer');

    const revoked = await request(app)
      .patch(`/api/admin/users/${officer.id}/revoke-officer`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(revoked.status).toBe(200);
    expect(revoked.body.data.user.officerApproved).toBe(false);

    const invalid = await request(app)
      .patch(`/api/admin/users/${farmer.id}/revoke-officer`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('INVALID_ROLE');
  });

  it('moderates community posts: disaster filter, comment counts, delete cascades', async () => {
    const admin = await createUser('admin');
    const farmer = await createUser('farmer');
    const post = await CommunityPost.create({
      author: farmer.id,
      authorRole: 'farmer',
      authorDistrict: 'Dhaka',
      section: 'general',
      scope: 'region',
      district: 'Dhaka',
      text: 'Flood damaged my paddy field',
      isDisasterReport: true,
      incentiveStatus: 'requested',
    });
    await CommunityPost.create({
      author: farmer.id,
      authorRole: 'farmer',
      section: 'general',
      scope: 'all',
      text: 'Normal harvest post',
    });
    await CommunityComment.create({
      post: post._id,
      author: farmer.id,
      authorRole: 'farmer',
      text: 'Same here',
    });

    const disasters = await request(app)
      .get('/api/admin/community/posts?disasterOnly=true')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(disasters.status).toBe(200);
    expect(disasters.body.pagination.total).toBe(1);
    expect(disasters.body.data[0].id).toBe(post.id);
    expect(disasters.body.data[0].commentCount).toBe(1);
    expect(disasters.body.data[0].isDisasterReport).toBe(true);

    const deleted = await request(app)
      .delete(`/api/admin/community/posts/${post.id}`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body.data.deletedComments).toBe(1);
    expect(await CommunityPost.countDocuments({})).toBe(1);
    expect(await CommunityComment.countDocuments({})).toBe(0);
  });

  it('returns the read-only market snapshot overview', async () => {
    const admin = await createUser('admin');

    const res = await request(app)
      .get('/api/admin/market/overview')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.items).toBeGreaterThan(0);
    expect(res.body.data.pricedItems).toBeGreaterThan(0);
    expect(res.body.data.retrievedAt).toBe('2026-12-10');
    expect(res.body.data.sources.length).toBeGreaterThan(0);
    expect(res.body.data.priceDates.latest).toBeTruthy();
    expect(res.body.data.crops).toHaveLength(res.body.data.items);
  });
});
