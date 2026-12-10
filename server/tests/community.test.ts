import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';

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

async function registerUser(
  email: string,
  role: 'farmer' | 'officer',
  district: string,
): Promise<TestUser> {
  const res = await request(app)
    .post('/api/auth/register')
    .send({
      name: `Community ${role} ${district}`,
      email,
      password: 'Password123!',
      role,
      language: 'bn',
      district,
      consent: { dataProcessing: true },
    });
  expect(res.status).toBe(201);
  const id = res.body.data.user.id as string;
  if (role === 'officer') {
    await User.findByIdAndUpdate(id, { officerApproved: true });
  }
  return { token: res.body.data.token as string, id };
}

function smallPhotoDataUrl(): string {
  // 1x1 transparent PNG.
  return (
    'data:image/png;base64,' +
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  );
}

function oversizedPhotoDataUrl(): string {
  // ~2.2 MB of decoded bytes — above the 2 MB cap.
  return 'data:image/png;base64,' + Buffer.alloc(2_200_000, 7).toString('base64');
}

// Generous per-test timeout: each test registers real users (bcrypt hashing
// on a small VM) before exercising the API.
describe('Agri Community (/api/community)', { timeout: 120_000 }, () => {
  it('requires authentication', async () => {
    const res = await request(app).get('/api/community/posts');
    expect(res.status).toBe(401);
  });

  it('lets a farmer post to the general feed and others comment', async () => {
    const farmer = await registerUser('c-farmer1@test.local', 'farmer', 'Bogura');
    const neighbour = await registerUser('c-farmer2@test.local', 'farmer', 'Khulna');

    const create = await request(app)
      .post('/api/community/posts')
      .set('Authorization', `Bearer ${farmer.token}`)
      .send({ text: 'আমার ধান ক্ষেতে পোকা দেখা দিয়েছে' });
    expect(create.status).toBe(201);
    expect(create.body.data).toMatchObject({
      section: 'general',
      scope: 'all',
      authorRole: 'farmer',
      authorDistrict: 'Bogura',
      commentCount: 0,
    });
    expect(create.body.data.author).toMatchObject({ name: expect.any(String), role: 'farmer' });
    const postId = create.body.data.id as string;

    const feed = await request(app)
      .get('/api/community/posts?scope=all')
      .set('Authorization', `Bearer ${neighbour.token}`);
    expect(feed.status).toBe(200);
    expect(feed.body.data).toHaveLength(1);
    expect(feed.body.data[0].id).toBe(postId);

    const comment = await request(app)
      .post(`/api/community/posts/${postId}/comments`)
      .set('Authorization', `Bearer ${neighbour.token}`)
      .send({ text: 'আমারও একই সমস্যা হয়েছিল' });
    expect(comment.status).toBe(201);
    expect(comment.body.data.authorRole).toBe('farmer');

    const comments = await request(app)
      .get(`/api/community/posts/${postId}/comments`)
      .set('Authorization', `Bearer ${farmer.token}`);
    expect(comments.status).toBe(200);
    expect(comments.body.data).toHaveLength(1);

    const feedAfter = await request(app)
      .get('/api/community/posts?scope=all')
      .set('Authorization', `Bearer ${farmer.token}`);
    expect(feedAfter.body.data[0].commentCount).toBe(1);
  });

  it('forbids farmers from posting in the officer-advice section (403)', async () => {
    const farmer = await registerUser('c-farmer3@test.local', 'farmer', 'Bogura');

    const res = await request(app)
      .post('/api/community/posts')
      .set('Authorization', `Bearer ${farmer.token}`)
      .send({ text: 'পরামর্শ', section: 'officer-advice' });
    expect(res.status).toBe(403);
  });

  it('lets an approved officer post advice, visible only in the advice view', async () => {
    const officer = await registerUser('c-officer1@test.local', 'officer', 'Bogura');
    const farmer = await registerUser('c-farmer4@test.local', 'farmer', 'Bogura');

    const create = await request(app)
      .post('/api/community/posts')
      .set('Authorization', `Bearer ${officer.token}`)
      .send({ text: 'এই সপ্তাহে ধানে ব্লাস্ট রোগের সতর্কতা', section: 'officer-advice' });
    expect(create.status).toBe(201);
    expect(create.body.data.authorRole).toBe('officer');

    const advice = await request(app)
      .get('/api/community/posts?scope=advice')
      .set('Authorization', `Bearer ${farmer.token}`);
    expect(advice.body.data).toHaveLength(1);

    const all = await request(app)
      .get('/api/community/posts?scope=all')
      .set('Authorization', `Bearer ${farmer.token}`);
    expect(all.body.data).toHaveLength(0);
  });

  it('scopes region posts to the requester district', async () => {
    const bogura = await registerUser('c-farmer5@test.local', 'farmer', 'Bogura');
    const khulna = await registerUser('c-farmer6@test.local', 'farmer', 'Khulna');

    const create = await request(app)
      .post('/api/community/posts')
      .set('Authorization', `Bearer ${bogura.token}`)
      .send({ text: 'বগুড়ায় বৃষ্টি হচ্ছে', scope: 'region' });
    expect(create.status).toBe(201);
    expect(create.body.data.district).toBe('Bogura');

    const ownRegion = await request(app)
      .get('/api/community/posts?scope=region')
      .set('Authorization', `Bearer ${bogura.token}`);
    expect(ownRegion.body.data).toHaveLength(1);

    const otherRegion = await request(app)
      .get('/api/community/posts?scope=region')
      .set('Authorization', `Bearer ${khulna.token}`);
    expect(otherRegion.body.data).toHaveLength(0);

    // Region posts do not leak into the country-wide feed.
    const all = await request(app)
      .get('/api/community/posts?scope=all')
      .set('Authorization', `Bearer ${khulna.token}`);
    expect(all.body.data).toHaveLength(0);
  });

  it('runs the disaster incentive workflow with officer + district checks', async () => {
    const farmer = await registerUser('c-farmer7@test.local', 'farmer', 'Bogura');
    const boguraOfficer = await registerUser('c-officer2@test.local', 'officer', 'Bogura');
    const khulnaOfficer = await registerUser('c-officer3@test.local', 'officer', 'Khulna');

    const create = await request(app)
      .post('/api/community/posts')
      .set('Authorization', `Bearer ${farmer.token}`)
      .send({
        text: 'বন্যায় ফসল ডুবে গেছে',
        scope: 'region',
        isDisasterReport: true,
        media: { type: 'photo', dataUrl: smallPhotoDataUrl() },
      });
    expect(create.status).toBe(201);
    expect(create.body.data.isDisasterReport).toBe(true);
    expect(create.body.data.incentiveStatus).toBe('requested');
    const postId = create.body.data.id as string;

    // Farmers cannot move the incentive status.
    const byFarmer = await request(app)
      .patch(`/api/community/posts/${postId}/incentive`)
      .set('Authorization', `Bearer ${farmer.token}`)
      .send({ status: 'reviewing' });
    expect(byFarmer.status).toBe(403);

    // An officer of another district cannot either.
    const byOtherOfficer = await request(app)
      .patch(`/api/community/posts/${postId}/incentive`)
      .set('Authorization', `Bearer ${khulnaOfficer.token}`)
      .send({ status: 'reviewing' });
    expect(byOtherOfficer.status).toBe(403);

    // The district's own officer can: requested → reviewing → arranged.
    const reviewing = await request(app)
      .patch(`/api/community/posts/${postId}/incentive`)
      .set('Authorization', `Bearer ${boguraOfficer.token}`)
      .send({ status: 'reviewing' });
    expect(reviewing.status).toBe(200);
    expect(reviewing.body.data.incentiveStatus).toBe('reviewing');

    const arranged = await request(app)
      .patch(`/api/community/posts/${postId}/incentive`)
      .set('Authorization', `Bearer ${boguraOfficer.token}`)
      .send({ status: 'arranged' });
    expect(arranged.status).toBe(200);
    expect(arranged.body.data.incentiveStatus).toBe('arranged');
  });

  it('rejects an oversized photo with a clear 400', async () => {
    const farmer = await registerUser('c-farmer8@test.local', 'farmer', 'Bogura');

    const res = await request(app)
      .post('/api/community/posts')
      .set('Authorization', `Bearer ${farmer.token}`)
      .send({ text: 'বড় ছবি', media: { type: 'photo', dataUrl: oversizedPhotoDataUrl() } });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('MEDIA_TOO_LARGE');
  });

  it('accepts a video link post and rejects an invalid video link', async () => {
    const farmer = await registerUser('c-farmer9@test.local', 'farmer', 'Bogura');

    const ok = await request(app)
      .post('/api/community/posts')
      .set('Authorization', `Bearer ${farmer.token}`)
      .send({ text: 'ভিডিও দেখুন', media: { type: 'video', url: 'https://www.youtube.com/watch?v=abc123' } });
    expect(ok.status).toBe(201);
    expect(ok.body.data.media).toMatchObject({ type: 'video', url: 'https://www.youtube.com/watch?v=abc123' });

    const bad = await request(app)
      .post('/api/community/posts')
      .set('Authorization', `Bearer ${farmer.token}`)
      .send({ text: 'ভিডিও', media: { type: 'video', url: 'not-a-url' } });
    expect(bad.status).toBe(400);
  });

  it('rejects an empty post', async () => {
    const farmer = await registerUser('c-farmer10@test.local', 'farmer', 'Bogura');
    const res = await request(app)
      .post('/api/community/posts')
      .set('Authorization', `Bearer ${farmer.token}`)
      .send({ text: '   ' });
    expect(res.status).toBe(400);
  });
});
