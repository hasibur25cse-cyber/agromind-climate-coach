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
  approveOfficer = true,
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
  if (role === 'officer' && approveOfficer) {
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

  it('exposes officerApproved in the author payload for the verified badge', async () => {
    const officer = await registerUser('c-officer-badge@test.local', 'officer', 'Bogura');
    const pendingOfficer = await registerUser(
      'c-officer-pending@test.local',
      'officer',
      'Bogura',
      false,
    );
    const farmer = await registerUser('c-farmer-badge@test.local', 'farmer', 'Bogura');

    const advice = await request(app)
      .post('/api/community/posts')
      .set('Authorization', `Bearer ${officer.token}`)
      .send({ text: 'যাচাইকৃত অফিসারের পরামর্শ', section: 'officer-advice' });
    expect(advice.status).toBe(201);
    expect(advice.body.data.author).toMatchObject({ role: 'officer', officerApproved: true });

    // An unapproved officer-role account must never look verified.
    const pendingPost = await request(app)
      .post('/api/community/posts')
      .set('Authorization', `Bearer ${pendingOfficer.token}`)
      .send({ text: 'অনুমোদনের অপেক্ষায় থাকা অফিসারের পোস্ট' });
    expect(pendingPost.status).toBe(201);
    expect(pendingPost.body.data.author).toMatchObject({
      role: 'officer',
      officerApproved: false,
    });

    const farmerPost = await request(app)
      .post('/api/community/posts')
      .set('Authorization', `Bearer ${farmer.token}`)
      .send({ text: 'কৃষকের পোস্ট' });
    expect(farmerPost.body.data.author.officerApproved).toBe(false);

    // Comments carry the same payload so officer advice is badged there too.
    const comment = await request(app)
      .post(`/api/community/posts/${farmerPost.body.data.id}/comments`)
      .set('Authorization', `Bearer ${officer.token}`)
      .send({ text: 'অফিসারের মন্তব্য' });
    expect(comment.status).toBe(201);
    expect(comment.body.data.author).toMatchObject({ role: 'officer', officerApproved: true });

    const feed = await request(app)
      .get('/api/community/posts?scope=advice')
      .set('Authorization', `Bearer ${farmer.token}`);
    expect(feed.body.data[0].author.officerApproved).toBe(true);
  });

  it('lets only approved officers and admins pin posts (toggle)', async () => {
    const farmer = await registerUser('c-farmer-pin@test.local', 'farmer', 'Bogura');
    const officer = await registerUser('c-officer-pin@test.local', 'officer', 'Bogura');
    const pendingOfficer = await registerUser(
      'c-officer-pin-pending@test.local',
      'officer',
      'Bogura',
      false,
    );
    const admin = await registerUser('c-admin-pin@test.local', 'farmer', 'Dhaka');
    await User.findByIdAndUpdate(admin.id, { role: 'admin' });

    const create = await request(app)
      .post('/api/community/posts')
      .set('Authorization', `Bearer ${farmer.token}`)
      .send({ text: 'পিন করার মতো পোস্ট' });
    const postId = create.body.data.id as string;
    expect(create.body.data.pinned).toBe(false);

    const byFarmer = await request(app)
      .patch(`/api/community/posts/${postId}/pin`)
      .set('Authorization', `Bearer ${farmer.token}`);
    expect(byFarmer.status).toBe(403);

    const byPendingOfficer = await request(app)
      .patch(`/api/community/posts/${postId}/pin`)
      .set('Authorization', `Bearer ${pendingOfficer.token}`);
    expect(byPendingOfficer.status).toBe(403);

    const pinned = await request(app)
      .patch(`/api/community/posts/${postId}/pin`)
      .set('Authorization', `Bearer ${officer.token}`);
    expect(pinned.status).toBe(200);
    expect(pinned.body.data.pinned).toBe(true);
    expect(pinned.body.data.pinnedBy).toBe(officer.id);
    expect(pinned.body.data.pinnedAt).toBeTruthy();

    // Toggling again unpins and clears the pin metadata.
    const unpinned = await request(app)
      .patch(`/api/community/posts/${postId}/pin`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(unpinned.status).toBe(200);
    expect(unpinned.body.data.pinned).toBe(false);
    expect(unpinned.body.data.pinnedBy).toBeNull();
    expect(unpinned.body.data.pinnedAt).toBeNull();

    // Admin can pin too.
    const adminPinned = await request(app)
      .patch(`/api/community/posts/${postId}/pin`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(adminPinned.status).toBe(200);
    expect(adminPinned.body.data.pinned).toBe(true);
    expect(adminPinned.body.data.pinnedBy).toBe(admin.id);
  });

  it('sorts pinned posts first, then newest first', async () => {
    const farmer = await registerUser('c-farmer-order@test.local', 'farmer', 'Bogura');
    const officer = await registerUser('c-officer-order@test.local', 'officer', 'Bogura');

    const ids: string[] = [];
    for (const text of ['প্রথম পোস্ট', 'দ্বিতীয় পোস্ট', 'তৃতীয় পোস্ট']) {
      const res = await request(app)
        .post('/api/community/posts')
        .set('Authorization', `Bearer ${farmer.token}`)
        .send({ text });
      ids.push(res.body.data.id as string);
    }

    // Pin the oldest post — it must jump to the top of the feed.
    await request(app)
      .patch(`/api/community/posts/${ids[0]}/pin`)
      .set('Authorization', `Bearer ${officer.token}`);

    const feed = await request(app)
      .get('/api/community/posts?scope=all')
      .set('Authorization', `Bearer ${farmer.token}`);
    expect(feed.body.data.map((post: { id: string }) => post.id)).toEqual([
      ids[0],
      ids[2],
      ids[1],
    ]);
    expect(feed.body.data[0].pinned).toBe(true);
  });

  it('searches posts by text, combined with the scope filter', async () => {
    const bogura = await registerUser('c-farmer-search1@test.local', 'farmer', 'Bogura');
    const khulna = await registerUser('c-farmer-search2@test.local', 'farmer', 'Khulna');
    const officer = await registerUser('c-officer-search@test.local', 'officer', 'Bogura');

    await request(app)
      .post('/api/community/posts')
      .set('Authorization', `Bearer ${bogura.token}`)
      .send({ text: 'Rice blast disease is spreading in my field' });
    await request(app)
      .post('/api/community/posts')
      .set('Authorization', `Bearer ${bogura.token}`)
      .send({ text: 'আলুর দাম বেড়েছে বাজারে' });
    await request(app)
      .post('/api/community/posts')
      .set('Authorization', `Bearer ${bogura.token}`)
      .send({ text: 'বগুড়ায় ধানের ব্লাস্ট রোগ', scope: 'region' });
    await request(app)
      .post('/api/community/posts')
      .set('Authorization', `Bearer ${officer.token}`)
      .send({ text: 'Blast prevention advice for this week', section: 'officer-advice' });

    // Case-insensitive match in the general feed.
    const blast = await request(app)
      .get('/api/community/posts?scope=all&q=BLAST')
      .set('Authorization', `Bearer ${khulna.token}`);
    expect(blast.status).toBe(200);
    expect(blast.body.data).toHaveLength(1);
    expect(blast.body.data[0].text).toContain('Rice blast');

    // Bangla text search.
    const potato = await request(app)
      .get(`/api/community/posts?scope=all&q=${encodeURIComponent('আলু')}`)
      .set('Authorization', `Bearer ${bogura.token}`);
    expect(potato.body.data).toHaveLength(1);

    // Search stays inside the region scope — Khulna sees no Bogura posts.
    const regionSearch = await request(app)
      .get(`/api/community/posts?scope=region&q=${encodeURIComponent('ব্লাস্ট')}`)
      .set('Authorization', `Bearer ${khulna.token}`);
    expect(regionSearch.body.data).toHaveLength(0);

    const ownRegionSearch = await request(app)
      .get(`/api/community/posts?scope=region&q=${encodeURIComponent('ব্লাস্ট')}`)
      .set('Authorization', `Bearer ${bogura.token}`);
    expect(ownRegionSearch.body.data).toHaveLength(1);

    // Advice scope search only returns advice posts.
    const adviceSearch = await request(app)
      .get('/api/community/posts?scope=advice&q=blast')
      .set('Authorization', `Bearer ${bogura.token}`);
    expect(adviceSearch.body.data).toHaveLength(1);
    expect(adviceSearch.body.data[0].section).toBe('officer-advice');

    // Regex-special characters in the query must not break or over-match.
    const special = await request(app)
      .get(`/api/community/posts?scope=all&q=${encodeURIComponent('a+b(')}`)
      .set('Authorization', `Bearer ${bogura.token}`);
    expect(special.status).toBe(200);
    expect(special.body.data).toHaveLength(0);
  });

  it('author deletes own photo post with comments; others cannot (issue 19)', async () => {
    const author = await registerUser('c-del-author@test.local', 'farmer', 'Bogura');
    const other = await registerUser('c-del-other@test.local', 'farmer', 'Bogura');

    const create = await request(app)
      .post('/api/community/posts')
      .set('Authorization', `Bearer ${author.token}`)
      .send({ text: 'আমার ক্ষেতের ছবি', media: { type: 'photo', dataUrl: smallPhotoDataUrl() } });
    expect(create.status).toBe(201);
    const postId = create.body.data.id as string;

    const comment = await request(app)
      .post(`/api/community/posts/${postId}/comments`)
      .set('Authorization', `Bearer ${other.token}`)
      .send({ text: 'ভালো হয়েছে' });
    expect(comment.status).toBe(201);

    const forbidden = await request(app)
      .delete(`/api/community/posts/${postId}`)
      .set('Authorization', `Bearer ${other.token}`);
    expect(forbidden.status).toBe(403);

    const unauthenticated = await request(app).delete(`/api/community/posts/${postId}`);
    expect(unauthenticated.status).toBe(401);

    const deleted = await request(app)
      .delete(`/api/community/posts/${postId}`)
      .set('Authorization', `Bearer ${author.token}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body.data).toMatchObject({ id: postId, deletedComments: 1 });

    const feed = await request(app)
      .get('/api/community/posts?scope=all')
      .set('Authorization', `Bearer ${author.token}`);
    expect(feed.body.data.map((post: { id: string }) => post.id)).not.toContain(postId);

    const again = await request(app)
      .delete(`/api/community/posts/${postId}`)
      .set('Authorization', `Bearer ${author.token}`);
    expect(again.status).toBe(404);
  });
});
