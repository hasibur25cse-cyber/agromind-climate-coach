import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import { LedgerEntry } from '../src/models/LedgerEntry.js';
import { FarmerNote } from '../src/models/FarmerNote.js';
import { OfficerMessage } from '../src/models/OfficerMessage.js';
import { CommunityPost } from '../src/models/CommunityPost.js';
import { CommunityComment } from '../src/models/CommunityComment.js';
import { MarketplaceListing } from '../src/models/Marketplace.js';
import { PushSubscription } from '../src/models/PushSubscription.js';
import { ipTokenKey } from '../src/middleware/rateLimiter.js';
import { isSafeWebhookUrl } from '../src/services/webhooks.js';
import { seasonKeyForDate } from '../src/services/cropRecommend.js';
import { clearMemoryCache } from '../src/services/cache.js';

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
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  clearMemoryCache();
});

let seq = 0;
async function makeUser(role: 'farmer' | 'officer' | 'admin', district?: string, approved = true) {
  seq += 1;
  const user = await User.create({
    name: `Audit ${role} ${seq}`,
    email: `audit${seq}@test.local`,
    passwordHash: bcrypt.hashSync('Password123!', 4),
    role,
    district,
    officerApproved: role === 'officer' ? approved : false,
    consent: { dataProcessing: true },
  });
  const token = jwt.sign({ userId: user.id, role, email: user.email }, env.JWT_SECRET);
  return { user, token, id: user.id as string };
}
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

async function makeFarm(ownerId: string, district = 'Bogura', extra: Record<string, unknown> = {}) {
  return Farm.create({
    owner: ownerId,
    name: 'Audit Farm',
    district,
    upazila: 'Bogura Sadar',
    location: { type: 'Point', coordinates: [89.37, 24.85] },
    crop: { name: 'rice', stage: 'vegetative' },
    crops: [{ name: 'rice' }],
    ...extra,
  });
}

describe('audit C regressions', { timeout: 120_000 }, () => {
  it('district-less officer cannot read another farm ledger / credit card', async () => {
    const farmer = await makeUser('farmer', 'Bogura');
    const officer = await makeUser('officer', undefined);
    const farm = await makeFarm(farmer.id);
    const res = await request(app).get(`/api/farms/${farm.id}/ledger`).set(auth(officer.token));
    expect(res.status).toBe(403);
    const credit = await request(app)
      .get(`/api/farms/${farm.id}/credit-readiness`)
      .set(auth(officer.token));
    expect(credit.status).toBe(403);
  });

  it('ledger summary covers all entries, not just the latest 1000', async () => {
    const farmer = await makeUser('farmer', 'Bogura');
    const farm = await makeFarm(farmer.id);
    await LedgerEntry.insertMany(
      Array.from({ length: 1005 }, (_, i) => ({
        farm: farm._id,
        type: 'income',
        category: 'sale',
        amountTk: 10,
        date: new Date(Date.now() - i * 1000),
        createdBy: farmer.id,
      })),
    );
    const res = await request(app).get(`/api/farms/${farm.id}/ledger`).set(auth(farmer.token));
    expect(res.status).toBe(200);
    expect(res.body.data.entries).toHaveLength(1000);
    expect(res.body.data.summary.entryCount).toBe(1005);
    expect(res.body.data.summary.totalIncome).toBe(10050);
  });

  it('region community post comments are district-scoped; pin is district-scoped', async () => {
    const author = await makeUser('farmer', 'Bogura');
    const outsider = await makeUser('farmer', 'Khulna');
    const officerOut = await makeUser('officer', 'Khulna');
    const post = await CommunityPost.create({
      author: author.id,
      authorRole: 'farmer',
      authorDistrict: 'Bogura',
      section: 'general',
      scope: 'region',
      district: 'Bogura',
      text: 'regional',
    });
    const read = await request(app)
      .get(`/api/community/posts/${post.id}/comments`)
      .set(auth(outsider.token));
    expect(read.status).toBe(403);
    const write = await request(app)
      .post(`/api/community/posts/${post.id}/comments`)
      .set(auth(outsider.token))
      .send({ text: 'hi' });
    expect(write.status).toBe(403);
    const pin = await request(app)
      .patch(`/api/community/posts/${post.id}/pin`)
      .set(auth(officerOut.token));
    expect(pin.status).toBe(403);
  });

  it('incentive cannot start when status is none (no evidence)', async () => {
    const author = await makeUser('farmer', 'Bogura');
    const officer = await makeUser('officer', 'Bogura');
    const post = await CommunityPost.create({
      author: author.id,
      authorRole: 'farmer',
      authorDistrict: 'Bogura',
      section: 'general',
      scope: 'region',
      district: 'Bogura',
      text: 'flood',
      isDisasterReport: true,
      incentiveStatus: 'none',
    });
    const res = await request(app)
      .patch(`/api/community/posts/${post.id}/incentive`)
      .set(auth(officer.token))
      .send({ status: 'reviewing' });
    expect(res.status).toBe(409);
  });

  it('empty base64 photo is rejected', async () => {
    const farmer = await makeUser('farmer', 'Bogura');
    const res = await request(app)
      .post('/api/community/posts')
      .set(auth(farmer.token))
      .send({ text: '', media: { type: 'photo', dataUrl: 'data:image/png;base64,====' } });
    expect(res.status).toBe(400);
  });

  it('message thread shows the newest messages (not only the first 200)', async () => {
    const farmer = await makeUser('farmer', 'Bogura');
    const farm = await makeFarm(farmer.id);
    await OfficerMessage.insertMany(
      Array.from({ length: 205 }, (_, i) => ({
        farm: farm._id,
        farmer: farmer.id,
        officer: null,
        senderRole: 'farmer',
        body: `msg-${i}`,
        createdAt: new Date(Date.now() + i * 1000),
      })),
    );
    const res = await request(app)
      .get(`/api/farms/${farm.id}/messages`)
      .set(auth(farmer.token));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(200);
    expect(res.body.data[199].body).toBe('msg-204');
    expect(res.body.data[0].body).toBe('msg-5');
  });

  it('comments show the newest comments (not only the first 500)', async () => {
    const author = await makeUser('farmer', 'Bogura');
    const post = await CommunityPost.create({
      author: author.id,
      authorRole: 'farmer',
      section: 'general',
      scope: 'all',
      text: 'x',
    });
    await CommunityComment.insertMany(
      Array.from({ length: 505 }, (_, i) => ({
        post: post._id,
        author: author.id,
        authorRole: 'farmer',
        text: `c-${i}`,
        createdAt: new Date(Date.now() + i * 1000),
      })),
    );
    const res = await request(app)
      .get(`/api/community/posts/${post.id}/comments`)
      .set(auth(author.token));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(500);
    expect(res.body.data[499].text).toBe('c-504');
  });

  it('farm delete cascades ledger, notes and messages', async () => {
    const farmer = await makeUser('farmer', 'Bogura');
    const farm = await makeFarm(farmer.id);
    await LedgerEntry.create({
      farm: farm._id, type: 'expense', category: 'seed', amountTk: 100, createdBy: farmer.id,
    });
    await FarmerNote.create({ farm: farm._id, author: farmer.id, body: 'note' });
    await OfficerMessage.create({
      farm: farm._id, farmer: farmer.id, officer: null, senderRole: 'farmer', body: 'hi',
    });
    const res = await request(app).delete(`/api/farms/${farm.id}`).set(auth(farmer.token));
    expect(res.status).toBe(200);
    expect(await LedgerEntry.countDocuments({ farm: farm._id })).toBe(0);
    expect(await FarmerNote.countDocuments({ farm: farm._id })).toBe(0);
    expect(await OfficerMessage.countDocuments({ farm: farm._id })).toBe(0);
  });

  it('data export includes ledger/notes/messages/community; account delete removes them', async () => {
    const farmer = await makeUser('farmer', 'Bogura');
    const farm = await makeFarm(farmer.id);
    await LedgerEntry.create({
      farm: farm._id, type: 'expense', category: 'seed', amountTk: 100, createdBy: farmer.id,
    });
    await CommunityPost.create({
      author: farmer.id, authorRole: 'farmer', section: 'general', scope: 'all', text: 'mine',
    });
    await PushSubscription.create({
      user: farmer.id,
      endpoint: 'https://push.example.com/abc',
      keys: { p256dh: 'k', auth: 'a' },
    });
    const exp = await request(app).get('/api/me/data-export').set(auth(farmer.token));
    expect(exp.status).toBe(200);
    expect(exp.body.ledgerEntries).toHaveLength(1);
    expect(exp.body.communityPosts).toHaveLength(1);

    const del = await request(app).delete('/api/me').set(auth(farmer.token)).send({ password: 'Password123!' });
    expect(del.status).toBe(200);
    expect(await LedgerEntry.countDocuments({})).toBe(0);
    expect(await CommunityPost.countDocuments({})).toBe(0);
    expect(await PushSubscription.countDocuments({})).toBe(0);
  });

  it('marketplace alias-district cache is invalidated on approval', async () => {
    const seller = await makeUser('farmer', 'Bogura');
    const admin = await makeUser('admin');
    const before = await request(app)
      .get('/api/marketplace/listings?district=Bogra')
      .set(auth(seller.token));
    expect(before.body.data).toHaveLength(0);
    const created = await request(app)
      .post('/api/marketplace/listings')
      .set(auth(seller.token))
      .send({ type: 'sale', title: 'Rice sale', district: 'Bogura', crop: 'rice', quantity: 10 });
    expect(created.status).toBe(201);
    const approve = await request(app)
      .patch(`/api/marketplace/listings/${created.body.data.id}/moderation`)
      .set(auth(admin.token))
      .send({ status: 'approved' });
    expect(approve.status).toBe(200);
    const after = await request(app)
      .get('/api/marketplace/listings?district=Bogra')
      .set(auth(seller.token));
    expect(after.body.data).toHaveLength(1);
    expect(await MarketplaceListing.countDocuments({ status: 'approved' })).toBe(1);
  });

  it('rate-limit key separates cookie-authenticated users behind one IP', () => {
    const base = { ip: '203.0.113.9', headers: {}, socket: {} } as never;
    const a = ipTokenKey({ ...(base as object), cookies: { token: 'aaa' } } as never);
    const b = ipTokenKey({ ...(base as object), cookies: { token: 'bbb' } } as never);
    expect(a).not.toBe(b);
  });

  it('malformed JSON is 400 and oversized body is 413, not 500', async () => {
    const bad = await request(app)
      .post('/api/support/reports')
      .set('Content-Type', 'application/json')
      .send('{not json');
    expect(bad.status).toBe(400);
    const big = await request(app)
      .post('/api/support/reports')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ category: 'app', message: 'x'.repeat(1_100_000) }));
    expect(big.status).toBe(413);
  });

  it('webhook: officer cannot subscribe to another district; https loopback/private rejected', async () => {
    const officer = await makeUser('officer', 'Bogura');
    const res = await request(app)
      .post('/api/webhooks')
      .set(auth(officer.token))
      .send({ url: 'https://receiver.example.com/hook', events: ['risk.alert'], district: 'Khulna' });
    expect(res.status).toBe(403);
    expect(isSafeWebhookUrl('https://127.0.0.1/hook')).toBe(false);
    expect(isSafeWebhookUrl('https://[fd00::1]/hook')).toBe(false);
    expect(isSafeWebhookUrl('https://[::1]/hook')).toBe(false);
  });

  it('push subscribe requires https endpoint', async () => {
    const farmer = await makeUser('farmer', 'Bogura');
    const res = await request(app)
      .post('/api/push/subscribe')
      .set(auth(farmer.token))
      .send({ endpoint: 'http://169.254.169.254/latest', keys: { p256dh: 'k', auth: 'a' } });
    expect(res.status).toBe(400);
  });

  it('admin pagination tolerates float page/limit', async () => {
    const admin = await makeUser('admin');
    const res = await request(app)
      .get('/api/admin/users?page=1.5&limit=2.5')
      .set(auth(admin.token));
    expect(res.status).toBe(200);
    expect(res.body.pagination.page).toBe(1);
    expect(res.body.pagination.limit).toBe(2);
  });

  it('geo crop-recommendations rejects an invalid season', async () => {
    const res = await request(app).get('/api/geo/crop-recommendations?district=Dhaka&season=monsoon');
    expect(res.status).toBe(400);
  });

  it('farm create rejects unknown district and mismatched upazila', async () => {
    const farmer = await makeUser('farmer', 'Bogura');
    const payload = {
      name: 'F',
      location: { type: 'Point', coordinates: [89.37, 24.85] },
      district: 'Nowherepur',
      upazila: 'Bogura Sadar',
      crop: { name: 'rice' },
    };
    const bad = await request(app).post('/api/farms').set(auth(farmer.token)).send(payload);
    expect(bad.status).toBe(400);
    const badUpazila = await request(app)
      .post('/api/farms')
      .set(auth(farmer.token))
      .send({ ...payload, district: 'Bogura', upazila: 'No Such Upazila' });
    expect(badUpazila.status).toBe(400);
  });

  it('season uses Asia/Dhaka calendar at month boundary', () => {
    // 2026-02-28 19:00 UTC = 2026-03-01 01:00 in Dhaka -> Kharif 1.
    expect(seasonKeyForDate(new Date('2026-02-28T19:00:00Z'))).toBe('kharif1');
  });

  it('officer-contact hides an unapproved assigned officer', async () => {
    const farmer = await makeUser('farmer', 'Bogura');
    const pending = await makeUser('officer', 'Bogura', false);
    await User.findByIdAndUpdate(pending.id, { phone: '01700000000' });
    const farm = await makeFarm(farmer.id, 'Bogura', { assignedOfficer: pending.id });
    const res = await request(app)
      .get(`/api/farms/${farm.id}/officer-contact`)
      .set(auth(farmer.token));
    expect(res.status).toBe(200);
    expect(res.body.data.map((c: { id: string }) => c.id)).not.toContain(pending.id);
  });

  it('knowledge source URL must be http(s)', async () => {
    const admin = await makeUser('admin');
    const res = await request(app)
      .post('/api/admin/knowledge')
      .set(auth(admin.token))
      .send({
        kind: 'source',
        title: 'T',
        publisher: 'P',
        url: 'javascript:alert(1)',
      });
    expect(res.status).toBe(400);
  });
});
