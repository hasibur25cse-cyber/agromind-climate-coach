import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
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

async function createUser(role: 'farmer' | 'officer' | 'admin') {
  const user = await User.create({
    name: `${role} user`,
    email: `${role}-${Math.random().toString(36).slice(2, 8)}@example.com`,
    passwordHash: 'not-a-real-hash',
    role,
    language: 'bn',
    district: 'Dhaka',
    consent: { dataProcessing: true },
    officerApproved: role === 'officer',
  });
  const token = jwt.sign({ userId: user.id, role: user.role, email: user.email }, env.JWT_SECRET);
  return { token, id: user.id };
}

// 1x1 transparent PNG.
const PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';

describe('আমার পরিকল্পনা — admin plan gallery', () => {
  it('admin creates, lists, completes and deletes own plan with all fields', async () => {
    const admin = await createUser('admin');
    const auth = { Authorization: `Bearer ${admin.token}` };

    const created = await request(app)
      .post('/api/admin/my-plans')
      .set(auth)
      .send({
        title: 'পাইলট পরিকল্পনা',
        body: 'একজন অফিসার, একটি জেলা',
        status: 'in_progress',
        progressPercent: 40,
        deadline: '2027-01-31T00:00:00.000Z',
        assignee: 'NEXT_AURA',
        tags: ['pilot', 'bogura'],
        costAmount: 1500,
        pdfUrl: 'https://example.com/plan.pdf',
        videoUrl: 'https://youtu.be/RdAUF05EqK8',
        researchLinks: [{ label: 'BARC', url: 'https://example.com/research' }],
        photoDataUrl: PNG_DATA_URL,
      });
    expect(created.status).toBe(201);
    expect(created.body.data.title).toBe('পাইলট পরিকল্পনা');
    expect(created.body.data.progressPercent).toBe(40);
    expect(created.body.data.tags).toEqual(['pilot', 'bogura']);
    expect(created.body.data.costAmount).toBe(1500);
    expect(created.body.data.researchLinks).toHaveLength(1);
    expect(created.body.data.photo.dataUrl).toBe(PNG_DATA_URL);
    const id = created.body.data.id as string;

    const list = await request(app).get('/api/admin/my-plans').set(auth);
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);

    const completed = await request(app)
      .patch(`/api/admin/my-plans/${id}`)
      .set(auth)
      .send({ status: 'completed' });
    expect(completed.status).toBe(200);
    expect(completed.body.data.progressPercent).toBe(100);
    expect(completed.body.data.completedAt).toBeTruthy();

    const filtered = await request(app).get('/api/admin/my-plans?status=completed').set(auth);
    expect(filtered.body.data).toHaveLength(1);

    const removed = await request(app).delete(`/api/admin/my-plans/${id}`).set(auth);
    expect(removed.status).toBe(200);
    const after = await request(app).get('/api/admin/my-plans').set(auth);
    expect(after.body.data).toHaveLength(0);
  });

  it('progress 100 marks the plan completed', async () => {
    const admin = await createUser('admin');
    const auth = { Authorization: `Bearer ${admin.token}` };
    const created = await request(app)
      .post('/api/admin/my-plans')
      .set(auth)
      .send({ title: 'শেষ ধাপ', progressPercent: 100 });
    expect(created.status).toBe(201);
    expect(created.body.data.status).toBe('completed');
    expect(created.body.data.completedAt).toBeTruthy();
  });

  it('farmer and officer get 403, anonymous gets 401', async () => {
    const farmer = await createUser('farmer');
    const officer = await createUser('officer');
    for (const user of [farmer, officer]) {
      const res = await request(app)
        .get('/api/admin/my-plans')
        .set('Authorization', `Bearer ${user.token}`);
      expect(res.status).toBe(403);
    }
    const anon = await request(app).get('/api/admin/my-plans');
    expect(anon.status).toBe(401);
  });

  it("another admin cannot see or modify someone else's plan", async () => {
    const owner = await createUser('admin');
    const other = await createUser('admin');
    const created = await request(app)
      .post('/api/admin/my-plans')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'গোপন পরিকল্পনা' });
    const id = created.body.data.id as string;

    const list = await request(app)
      .get('/api/admin/my-plans')
      .set('Authorization', `Bearer ${other.token}`);
    expect(list.body.data).toHaveLength(0);

    const patch = await request(app)
      .patch(`/api/admin/my-plans/${id}`)
      .set('Authorization', `Bearer ${other.token}`)
      .send({ status: 'completed' });
    expect(patch.status).toBe(404);
  });

  it('rejects invalid links and spoofed photo bytes', async () => {
    const admin = await createUser('admin');
    const auth = { Authorization: `Bearer ${admin.token}` };

    const badPdf = await request(app)
      .post('/api/admin/my-plans')
      .set(auth)
      .send({ title: 'x', pdfUrl: 'javascript:alert(1)' });
    expect(badPdf.status).toBe(400);

    const badResearch = await request(app)
      .post('/api/admin/my-plans')
      .set(auth)
      .send({ title: 'x', researchLinks: [{ label: '', url: 'ftp://example.com' }] });
    expect(badResearch.status).toBe(400);

    const spoofed = await request(app)
      .post('/api/admin/my-plans')
      .set(auth)
      .send({
        title: 'x',
        photoDataUrl: `data:image/png;base64,${Buffer.from('<html>hi</html>').toString('base64')}`,
      });
    expect(spoofed.status).toBe(400);
  });
});
