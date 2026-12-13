import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import { RiskSnapshot } from '../src/models/RiskSnapshot.js';
import { AdviceRecord } from '../src/models/AdviceRecord.js';
import { CommunityPost } from '../src/models/CommunityPost.js';
import { CommunityComment } from '../src/models/CommunityComment.js';
import { OfficerMessage } from '../src/models/OfficerMessage.js';
import { aggregateDistricts, computeWeatherIndex } from '../src/services/analytics.js';
import { clearMemoryCache } from '../src/services/cache.js';

describe('weather index computation (pure)', () => {
  const row = (over: Record<string, unknown>) => ({
    farmId: 'f1',
    district: 'Khulna',
    riskType: 'heavy_rain' as const,
    level: 'low' as const,
    computedAt: new Date('2026-12-01T00:00:00Z'),
    inputs: { dataThrough: '2026-12-01', rainfall7dMm: 10, tmax: 30, consecutiveDryDays: 2 },
    ...over,
  });

  it('de-duplicates recomputations and computes trigger rates + index', () => {
    const result = computeWeatherIndex([
      row({ level: 'low' }),
      // Same farm+peril+day recomputed later as high: latest wins, counted once.
      row({ level: 'high', computedAt: new Date('2026-12-01T06:00:00Z') }),
      row({ farmId: 'f2', level: 'low', inputs: { dataThrough: '2026-12-01', rainfall7dMm: 20, tmax: 32 } }),
      row({ riskType: 'drought', level: 'moderate', inputs: { dataThrough: '2026-12-01', rainfall7dMm: 10, tmax: 30, consecutiveDryDays: 16 } }),
      row({ riskType: 'heat', level: 'unknown', inputs: { dataThrough: '2026-12-01' } }),
    ]);
    expect(result).toHaveLength(1);
    const khulna = result[0];
    expect(khulna.observations).toBe(4);
    expect(khulna.perils.heavy_rain).toEqual({ assessed: 2, triggers: 1, triggerRatePct: 50 });
    expect(khulna.perils.drought.triggerRatePct).toBe(100);
    expect(khulna.perils.heat).toEqual({ assessed: 0, triggers: 0, triggerRatePct: null });
    // mean(50, 100) = 75; heat/cold excluded (no assessed data).
    expect(khulna.indexScore).toBe(75);
    // Rainfall averaged over farm-days (f1=10, f2=20), not snapshots.
    expect(khulna.avgRainfall7dMm).toBe(15);
    expect(khulna.maxConsecutiveDryDays).toBe(16);
    expect(khulna.periodStart).toBe('2026-12-01');
  });

  it('empty input -> empty output (honest empty state)', () => {
    expect(computeWeatherIndex([])).toEqual([]);
  });
});

describe('district aggregation (pure)', () => {
  it('counts farms, farmers, distinct crops and high-risk farms', () => {
    const result = aggregateDistricts(
      [
        { id: '1', district: 'Khulna', owner: 'a', cropNames: ['Boro rice', 'Potato'] },
        { id: '2', district: 'Khulna', owner: 'a', cropNames: ['Boro rice'] },
        { id: '3', district: 'Dhaka', owner: 'b', cropNames: ['Onion'] },
      ],
      new Set(['1']),
      new Set(['1', '3']),
    );
    expect(result[0]).toMatchObject({
      district: 'Khulna', farms: 2, farmers: 1, crops: 2, highRiskFarms: 1, farmsWithRiskData: 1,
    });
    expect(result[0].topCrops[0]).toEqual({ crop: 'Boro rice', farms: 2 });
    expect(result[1]).toMatchObject({ district: 'Dhaka', farms: 1, highRiskFarms: 0 });
  });
});

describe('analytics + weather-index endpoints', () => {
  let mongoServer: MongoMemoryServer;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  }, 300000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    clearMemoryCache();
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  });

  const token = (u: { _id: unknown; role: string; email: string }) =>
    jwt.sign({ userId: String(u._id), role: u.role, email: u.email }, env.JWT_SECRET);

  async function seed() {
    const farmer = await User.create({
      name: 'Farmer K', email: 'fk@example.com', passwordHash: 'x', role: 'farmer',
      language: 'en', district: 'Khulna', consent: { dataProcessing: true, acceptedAt: new Date() },
    });
    const otherFarmer = await User.create({
      name: 'Farmer D', email: 'fd@example.com', passwordHash: 'x', role: 'farmer',
      language: 'en', district: 'Dhaka', consent: { dataProcessing: true, acceptedAt: new Date() },
    });
    const officer = await User.create({
      name: 'Officer K', email: 'ok@example.com', passwordHash: 'x', role: 'officer',
      language: 'en', district: 'Khulna', officerApproved: true,
      consent: { dataProcessing: true, acceptedAt: new Date() },
    });
    const admin = await User.create({
      name: 'Admin', email: 'ad@example.com', passwordHash: 'x', role: 'admin',
      language: 'en', consent: { dataProcessing: true, acceptedAt: new Date() },
    });
    const farmK = await Farm.create({
      owner: farmer._id, name: 'Khulna Farm', location: { type: 'Point', coordinates: [89.5, 22.8] },
      district: 'Khulna', upazila: 'Dumuria', crop: { name: 'Boro rice', stage: 'flowering' },
      crops: [{ name: 'Potato', stage: 'vegetative' }],
    });
    const farmD = await Farm.create({
      owner: otherFarmer._id, name: 'Dhaka Farm', location: { type: 'Point', coordinates: [90.4, 23.8] },
      district: 'Dhaka', upazila: 'Savar', crop: { name: 'Onion', stage: 'vegetative' },
    });
    const snap = await RiskSnapshot.create({
      farm: farmK._id, riskType: 'heavy_rain', level: 'high', score: 85,
      explanation: 'test', ruleVersion: '1.0.0', confidence: 'high',
      inputs: { dataThrough: '2026-12-01', rainfall7dMm: 60, tmax: 31, consecutiveDryDays: 0 },
      dataSources: [{ name: 'NASA POWER', type: 'weather' }],
    });
    await RiskSnapshot.create({
      farm: farmD._id, riskType: 'heat', level: 'low', score: 15,
      explanation: 'test', ruleVersion: '1.0.0', confidence: 'high',
      inputs: { dataThrough: '2026-12-01', rainfall7dMm: 5, tmax: 30 },
      dataSources: [{ name: 'NASA POWER', type: 'weather' }],
    });
    await AdviceRecord.create({
      farm: farmK._id, riskSnapshot: snap._id, language: 'bn',
      actions: [{ text: 'drain water' }], whyThisAdvice: 'heavy rain',
      confidence: 'high', escalatedToOfficer: true,
    });
    const post = await CommunityPost.create({
      author: farmer._id, authorRole: 'farmer', authorDistrict: 'Khulna',
      section: 'officer-advice', scope: 'region', district: 'Khulna', text: 'help',
    });
    await CommunityPost.create({
      author: otherFarmer._id, authorRole: 'farmer', authorDistrict: 'Dhaka',
      section: 'general', scope: 'region', district: 'Dhaka', text: 'dhaka post',
    });
    await CommunityComment.create({ post: post._id, author: officer._id, authorRole: 'officer', text: 'reply' });
    await OfficerMessage.create({
      farm: farmK._id, farmer: farmer._id, officer: officer._id, senderRole: 'officer', body: 'advice',
    });
    await OfficerMessage.create({
      farm: farmK._id, farmer: farmer._id, senderRole: 'farmer', body: 'question',
    });
    return { farmer, officer, admin };
  }

  it('requires authentication and officer/admin role', async () => {
    const { farmer } = await seed();
    for (const path of ['/api/officer/analytics', '/api/officer/weather-index']) {
      expect((await request(app).get(path)).status).toBe(401);
      const forbidden = await request(app).get(path).set('Authorization', `Bearer ${token(farmer)}`);
      expect(forbidden.status).toBe(403);
    }
  });

  it('officer sees only own-district aggregates + programme counts, no personal data', async () => {
    const { officer } = await seed();
    const res = await request(app).get('/api/officer/analytics').set('Authorization', `Bearer ${token(officer)}`);
    expect(res.status).toBe(200);
    expect(res.body.data.scopeDistrict).toBe('Khulna');
    expect(res.body.data.totals).toMatchObject({ farms: 1, farmers: 1, districts: 1, crops: 2, highRiskFarms: 1 });
    expect(res.body.data.districts).toHaveLength(1);
    expect(res.body.data.districts[0].district).toBe('Khulna');
    expect(res.body.data.program).toEqual({
      adviceGiven: 1, adviceEscalated: 1, communityPosts: 1, officerAdvicePosts: 1,
      communityComments: 1, officerReplies: 1, farmerMessages: 1,
    });
    expect(JSON.stringify(res.body)).not.toContain('Farmer K');
    expect(JSON.stringify(res.body)).not.toContain('fk@example.com');
    // Second call is served from the 5-minute cache.
    const again = await request(app).get('/api/officer/analytics').set('Authorization', `Bearer ${token(officer)}`);
    expect(again.body.data.cached).toBe(true);
    expect(again.body.data.generatedAt).toBe(res.body.data.generatedAt);
  });

  it('officer requesting another district is forbidden', async () => {
    const { officer } = await seed();
    const res = await request(app)
      .get('/api/officer/analytics?district=Dhaka')
      .set('Authorization', `Bearer ${token(officer)}`);
    expect(res.status).toBe(403);
  });

  it('admin sees all districts; weather index is transparent and scoped', async () => {
    const { admin, officer } = await seed();
    const analytics = await request(app).get('/api/officer/analytics').set('Authorization', `Bearer ${token(admin)}`);
    expect(analytics.body.data.totals).toMatchObject({ farms: 2, farmers: 2, districts: 2, crops: 3, highRiskFarms: 1 });
    expect(analytics.body.data.program.communityPosts).toBe(2);

    const index = await request(app).get('/api/officer/weather-index').set('Authorization', `Bearer ${token(officer)}`);
    expect(index.status).toBe(200);
    expect(index.body.data.districts).toHaveLength(1);
    expect(index.body.data.districts[0]).toMatchObject({ district: 'Khulna', indexScore: 100, avgRainfall7dMm: 60 });
    expect(index.body.data.thresholds.heavyRainMmPerDay).toBe(23);
    expect(index.body.data.formula).toContain('indexScore');
    expect(index.body.data.disclaimer).toContain('not an insurance product');
  });

  it('empty scope returns honest zeroes / empty districts', async () => {
    const officer = await User.create({
      name: 'Officer Empty', email: 'oe@example.com', passwordHash: 'x', role: 'officer',
      language: 'en', district: 'Barishal', officerApproved: true,
      consent: { dataProcessing: true, acceptedAt: new Date() },
    });
    const analytics = await request(app).get('/api/officer/analytics').set('Authorization', `Bearer ${token(officer)}`);
    expect(analytics.body.data.totals.farms).toBe(0);
    expect(analytics.body.data.districts).toEqual([]);
    expect(analytics.body.data.program.communityPosts).toBe(0);
    const index = await request(app).get('/api/officer/weather-index').set('Authorization', `Bearer ${token(officer)}`);
    expect(index.body.data.districts).toEqual([]);
    expect(index.body.data.snapshotCount).toBe(0);
  });
});
