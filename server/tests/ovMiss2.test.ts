import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import { CommunityPost } from '../src/models/CommunityPost.js';
import { AdviceRecord } from '../src/models/AdviceRecord.js';
import { Notification } from '../src/models/Notification.js';
import { generateCropTaskReminders } from '../src/services/cropTaskReminders.js';
import { toCsv } from '../src/services/csv.js';
import { env } from '../src/config/env.js';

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
});

async function createUser(role: 'farmer' | 'admin' = 'farmer', district = 'Bogura') {
  const user = await User.create({
    name: `${role} user`,
    email: `${role}-${Math.random().toString(36).slice(2, 8)}@example.com`,
    passwordHash: 'SECRET_HASH_VALUE',
    role,
    language: 'bn',
    district,
    consent: { dataProcessing: true },
  });
  const token = jwt.sign({ userId: user.id, role: user.role, email: user.email }, env.JWT_SECRET);
  return { token, id: user.id, auth: { Authorization: `Bearer ${token}` } };
}

async function makePost(authorId: string, text = 'সন্দেহজনক পোস্ট') {
  return CommunityPost.create({ author: authorId, authorRole: 'farmer', text, section: 'general', scope: 'all' });
}

async function makeFarm(ownerId: string, nextTaskDate?: Date) {
  return Farm.create({
    owner: ownerId,
    name: 'আমার খামার',
    location: { type: 'Point', coordinates: [89.37, 24.85] },
    district: 'Bogura',
    upazila: 'Bogura Sadar',
    crop: { name: 'ধান' },
    crops: [
      {
        name: 'ধান',
        stage: 'vegetative',
        ...(nextTaskDate
          ? { nextTask: { type: 'fertilizer', date: nextTaskDate, note: 'ইউরিয়া' } }
          : {}),
      },
    ],
  });
}

describe('community post report + moderation', () => {
  it('one report per user; own post rejected; admin sees count, dismisses, hides', async () => {
    const author = await createUser();
    const reporter = await createUser();
    const reporter2 = await createUser();
    const admin = await createUser('admin');
    const post = await makePost(author.id);

    const own = await request(app).post(`/api/community/posts/${post.id}/report`).set(author.auth).send({});
    expect(own.status).toBe(400);

    const first = await request(app)
      .post(`/api/community/posts/${post.id}/report`)
      .set(reporter.auth)
      .send({ reason: 'ভুল তথ্য' });
    expect(first.status).toBe(201);
    expect(first.body.data.reportCount).toBe(1);

    const dup = await request(app).post(`/api/community/posts/${post.id}/report`).set(reporter.auth).send({});
    expect(dup.status).toBe(409);

    await request(app).post(`/api/community/posts/${post.id}/report`).set(reporter2.auth).send({});

    const farmerList = await request(app).get('/api/admin/community/posts?reportedOnly=true').set(reporter.auth);
    expect(farmerList.status).toBe(403);

    const list = await request(app).get('/api/admin/community/posts?reportedOnly=true').set(admin.auth);
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].reportCount).toBe(2);
    expect(list.body.data[0].reports[0].reason).toBeDefined();

    const dismiss = await request(app)
      .patch(`/api/admin/community/posts/${post.id}/reports/dismiss`)
      .set(admin.auth);
    expect(dismiss.status).toBe(200);
    expect(dismiss.body.data.dismissed).toBe(2);
    const afterDismiss = await request(app)
      .get('/api/admin/community/posts?reportedOnly=true')
      .set(admin.auth);
    expect(afterDismiss.body.data).toHaveLength(0);

    // Re-report after dismiss is still one-per-user (409), hide removes from feed.
    const hide = await request(app)
      .patch(`/api/admin/community/posts/${post.id}/hide`)
      .set(admin.auth)
      .send({ hidden: true });
    expect(hide.status).toBe(200);
    const feed = await request(app).get('/api/community/posts?scope=all').set(reporter.auth);
    expect(feed.body.data.map((p: { id: string }) => p.id)).not.toContain(post.id);
    const comments = await request(app).get(`/api/community/posts/${post.id}/comments`).set(reporter.auth);
    expect(comments.status).toBe(404);

    const unhide = await request(app)
      .patch(`/api/admin/community/posts/${post.id}/hide`)
      .set(admin.auth)
      .send({ hidden: false });
    expect(unhide.body.data.hidden).toBe(false);
    const feed2 = await request(app).get('/api/community/posts?scope=all').set(reporter.auth);
    expect(feed2.body.data.map((p: { id: string }) => p.id)).toContain(post.id);
  });
});

describe('crop-task reminders (farmer-set nextTask only)', () => {
  it('due task creates one deduped bell notification; far-future task none', async () => {
    const farmer = await createUser();
    const tomorrow = new Date(Date.now() + 86_400_000);
    await makeFarm(farmer.id, tomorrow);

    const created = await generateCropTaskReminders(farmer.id);
    expect(created).toBe(1);
    const again = await generateCropTaskReminders(farmer.id);
    expect(again).toBe(0);
    expect(await Notification.countDocuments({ type: 'crop_task' })).toBe(1);

    const bell = await request(app).get('/api/notifications').set(farmer.auth);
    expect(bell.status).toBe(200);
    const item = bell.body.data.items.find((i: { type: string }) => i.type === 'crop_task');
    expect(item).toBeDefined();
    expect(item.body).toContain('আপনার নিজের পরিকল্পনা');
    // Bell fetch again still deduped.
    await request(app).get('/api/notifications').set(farmer.auth);
    expect(await Notification.countDocuments({ type: 'crop_task' })).toBe(1);
  });

  it('task 30+ days ahead creates nothing', async () => {
    const farmer = await createUser();
    await makeFarm(farmer.id, new Date(Date.now() + 40 * 86_400_000));
    expect(await generateCropTaskReminders(farmer.id)).toBe(0);
  });
});

describe('market watchlist + admin notice', () => {
  it('watch/unwatch, unknown crop rejected, notify deduped with snapshot date honesty', async () => {
    const farmer = await createUser();
    const other = await createUser();
    const admin = await createUser('admin');

    const bad = await request(app).post('/api/market/watchlist').set(farmer.auth).send({ cropKey: 'nope' });
    expect(bad.status).toBe(404);

    const add = await request(app).post('/api/market/watchlist').set(farmer.auth).send({ cropKey: 'rice' });
    expect(add.status).toBe(201);
    expect(add.body.data.cropKeys).toEqual(['rice']);
    await request(app).post('/api/market/watchlist').set(farmer.auth).send({ cropKey: 'rice' });
    const list = await request(app).get('/api/market/watchlist').set(farmer.auth);
    expect(list.body.data.cropKeys).toEqual(['rice']);
    expect(list.body.data.retrievedAt).toBeTruthy();

    const farmerNotify = await request(app).post('/api/admin/market/notify-watchers').set(farmer.auth).send({});
    expect(farmerNotify.status).toBe(403);

    const notify = await request(app).post('/api/admin/market/notify-watchers').set(admin.auth).send({});
    expect(notify.status).toBe(200);
    expect(notify.body.data.notified).toBe(1);
    const note = await Notification.findOne({ type: 'market_update' });
    expect(note!.body).toContain('সর্বশেষ হালনাগাদ');
    expect(note!.body).toContain('লাইভ) দাম নয়');
    expect(String(note!.userId)).toBe(farmer.id);

    const notifyAgain = await request(app).post('/api/admin/market/notify-watchers').set(admin.auth).send({});
    expect(notifyAgain.body.data.notified).toBe(0);
    expect(notifyAgain.body.data.skipped).toBe(1);
    expect(await Notification.countDocuments({ type: 'market_update', userId: other.id })).toBe(0);

    const remove = await request(app).delete('/api/market/watchlist/rice').set(farmer.auth);
    expect(remove.body.data.cropKeys).toEqual([]);
  });
});

describe('saved items', () => {
  it('save post + own advice, list, delete; other farmer advice 404', async () => {
    const farmer = await createUser();
    const other = await createUser();
    const post = await makePost(other.id, 'ভালো পোস্ট');
    const farm = await makeFarm(farmer.id);
    const advice = await AdviceRecord.create({
      farm: farm._id,
      riskSnapshot: new mongoose.Types.ObjectId(),
      actions: [{ text: 'সেচ দিন' }],
      whyThisAdvice: 'কারণ',
      confidence: 'moderate',
    });

    const savePost = await request(app).post('/api/saved').set(farmer.auth).send({ kind: 'post', refId: post.id });
    expect(savePost.status).toBe(201);
    const saveAgain = await request(app).post('/api/saved').set(farmer.auth).send({ kind: 'post', refId: post.id });
    expect(saveAgain.status).toBe(200);

    const saveAdvice = await request(app).post('/api/saved').set(farmer.auth).send({ kind: 'advice', refId: advice.id });
    expect(saveAdvice.status).toBe(201);
    expect(saveAdvice.body.data.body).toContain('সেচ দিন');

    const steal = await request(app).post('/api/saved').set(other.auth).send({ kind: 'advice', refId: advice.id });
    expect(steal.status).toBe(404);

    const list = await request(app).get('/api/saved').set(farmer.auth);
    expect(list.body.data).toHaveLength(2);
    const otherList = await request(app).get('/api/saved').set(other.auth);
    expect(otherList.body.data).toHaveLength(0);

    const del = await request(app).delete(`/api/saved/${savePost.body.data.id}`).set(other.auth);
    expect(del.status).toBe(404);
    const delOwn = await request(app).delete(`/api/saved/${savePost.body.data.id}`).set(farmer.auth);
    expect(delOwn.status).toBe(200);
    expect((await request(app).get('/api/saved').set(farmer.auth)).body.data).toHaveLength(1);
  });
});

describe('admin CSV export', () => {
  it('users/farms CSV admin-only, no password hash, formula-injection guarded', async () => {
    const farmer = await createUser();
    const admin = await createUser('admin');
    await User.create({
      name: '=HYPERLINK("evil")',
      email: 'evil@example.com',
      passwordHash: 'SECRET_HASH_VALUE',
      role: 'farmer',
      consent: { dataProcessing: true },
    });
    await makeFarm(farmer.id);

    expect((await request(app).get('/api/admin/export/users.csv').set(farmer.auth)).status).toBe(403);
    expect((await request(app).get('/api/admin/export/farms.csv')).status).toBe(401);

    const users = await request(app).get('/api/admin/export/users.csv').set(admin.auth);
    expect(users.status).toBe(200);
    expect(users.headers['content-type']).toContain('text/csv');
    expect(users.headers['content-disposition']).toContain('agromind-users.csv');
    expect(users.text).toContain('id,name,email,role');
    expect(users.text).not.toContain('SECRET_HASH_VALUE');
    expect(users.text).not.toContain('passwordHash');
    expect(users.text).toContain("'=HYPERLINK");

    const farms = await request(app).get('/api/admin/export/farms.csv').set(admin.auth);
    expect(farms.status).toBe(200);
    expect(farms.text).toContain('আমার খামার');
    expect(farms.text).toContain('Bogura');
  });

  it('toCsv quotes commas/quotes/newlines', () => {
    const csv = toCsv(['a', 'b'], [['x,y', 'he said "hi"\nbye']]);
    expect(csv).toContain('"x,y","he said ""hi""\nbye"');
  });
});
