import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Notification } from '../src/models/Notification.js';
import { createNotification } from '../src/services/notifications.js';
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

async function createUser(
  role: 'farmer' | 'officer' | 'admin',
  district = 'Bogura',
  officerApproved = role === 'officer',
) {
  const user = await User.create({
    name: `${role} user`,
    email: `${role}-${Math.random().toString(36).slice(2, 8)}@example.com`,
    passwordHash: 'not-a-real-hash',
    role,
    language: 'bn',
    district,
    consent: { dataProcessing: true },
    officerApproved,
  });
  const token = jwt.sign({ userId: user.id, role: user.role, email: user.email }, env.JWT_SECRET);
  return { token, id: user.id, auth: { Authorization: `Bearer ${token}` } };
}

describe('Notifications (/api/notifications)', () => {
  it('unauthenticated list is 401', async () => {
    const res = await request(app).get('/api/notifications');
    expect(res.status).toBe(401);
  });

  it('farmer sees own + all + own-district, not other user / other district; unread count matches', async () => {
    const farmer = await createUser('farmer', 'Bogra'); // legacy spelling
    const other = await createUser('farmer', 'Dhaka');

    await createNotification({ audience: 'user', userId: farmer.id, type: 'officer_reply', title: 'own', body: 'b' });
    await createNotification({ audience: 'user', userId: other.id, type: 'officer_reply', title: 'other-user', body: 'b' });
    await createNotification({ audience: 'all', type: 'announcement', title: 'national', body: 'b' });
    await createNotification({ audience: 'district', district: 'Bogura', type: 'announcement', title: 'own-district', body: 'b' });
    await createNotification({ audience: 'district', district: 'Dhaka', type: 'announcement', title: 'other-district', body: 'b' });

    const res = await request(app).get('/api/notifications').set(farmer.auth);
    expect(res.status).toBe(200);
    const titles = res.body.data.items.map((i: { title: string }) => i.title).sort();
    expect(titles).toEqual(['national', 'own', 'own-district']);
    expect(res.body.data.unreadCount).toBe(3);
    expect(res.body.data.items.every((i: { read: boolean }) => i.read === false)).toBe(true);
  });

  it('mark read works for visible, 404 for other user/district rows; read-all clears unread', async () => {
    const farmer = await createUser('farmer', 'Bogura');
    const other = await createUser('farmer', 'Dhaka');
    const own = await createNotification({ audience: 'all', type: 'announcement', title: 'national', body: 'b' });
    const otherUser = await createNotification({ audience: 'user', userId: other.id, type: 'system', title: 'x', body: 'b' });
    const otherDistrict = await createNotification({ audience: 'district', district: 'Dhaka', type: 'announcement', title: 'y', body: 'b' });
    await createNotification({ audience: 'user', userId: farmer.id, type: 'risk_alert', title: 'risk', body: 'b' });

    const read = await request(app).post(`/api/notifications/${own!.id}/read`).set(farmer.auth);
    expect(read.status).toBe(200);

    const forbidden1 = await request(app).post(`/api/notifications/${otherUser!.id}/read`).set(farmer.auth);
    expect(forbidden1.status).toBe(404);
    const forbidden2 = await request(app).post(`/api/notifications/${otherDistrict!.id}/read`).set(farmer.auth);
    expect(forbidden2.status).toBe(404);

    let list = await request(app).get('/api/notifications').set(farmer.auth);
    expect(list.body.data.unreadCount).toBe(1);

    const all = await request(app).post('/api/notifications/read-all').set(farmer.auth);
    expect(all.status).toBe(200);
    list = await request(app).get('/api/notifications').set(farmer.auth);
    expect(list.body.data.unreadCount).toBe(0);
    expect(list.body.data.items.every((i: { read: boolean }) => i.read)).toBe(true);
    // Other user's row untouched.
    const otherDoc = await Notification.findById(otherUser!.id);
    expect(otherDoc!.readBy).toHaveLength(0);
  });

  it('farmer cannot create announcement (403)', async () => {
    const farmer = await createUser('farmer');
    const res = await request(app)
      .post('/api/notifications')
      .set(farmer.auth)
      .send({ audience: 'all', title: 't', body: 'b' });
    expect(res.status).toBe(403);
  });

  it('officer announces to own district only; all/other-district rejected', async () => {
    const officer = await createUser('officer', 'Bogura');
    const ok = await request(app)
      .post('/api/notifications')
      .set(officer.auth)
      .send({ audience: 'district', title: 'জেলা ঘোষণা', body: 'বিস্তারিত' });
    expect(ok.status).toBe(201);
    expect(ok.body.data.district).toBe('Bogura');

    const national = await request(app)
      .post('/api/notifications')
      .set(officer.auth)
      .send({ audience: 'all', title: 't', body: 'b' });
    expect(national.status).toBe(403);

    const otherDistrict = await request(app)
      .post('/api/notifications')
      .set(officer.auth)
      .send({ audience: 'district', district: 'Dhaka', title: 't', body: 'b' });
    expect(otherDistrict.status).toBe(403);
  });

  it('admin announces nationally and to a named district; external link rejected', async () => {
    const admin = await createUser('admin', 'Dhaka');
    const farmer = await createUser('farmer', 'Bogura');

    const national = await request(app)
      .post('/api/notifications')
      .set(admin.auth)
      .send({ audience: 'all', title: 'জাতীয় ঘোষণা', body: 'সবার জন্য', link: '/app/community' });
    expect(national.status).toBe(201);

    const district = await request(app)
      .post('/api/notifications')
      .set(admin.auth)
      .send({ audience: 'district', district: 'Bogra', title: 'বগুড়া', body: 'জেলার জন্য' });
    expect(district.status).toBe(201);
    expect(district.body.data.district).toBe('Bogura');

    const external = await request(app)
      .post('/api/notifications')
      .set(admin.auth)
      .send({ audience: 'all', title: 't', body: 'b', link: 'https://evil.example.com' });
    expect(external.status).toBe(400);

    const protocolRelative = await request(app)
      .post('/api/notifications')
      .set(admin.auth)
      .send({ audience: 'all', title: 't', body: 'b', link: '//evil.example.com' });
    expect(protocolRelative.status).toBe(400);

    const list = await request(app).get('/api/notifications').set(farmer.auth);
    expect(list.body.data.unreadCount).toBe(2);
  });
});
