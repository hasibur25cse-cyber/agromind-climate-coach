import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import { OfficerMessage } from '../src/models/OfficerMessage.js';
import { SupportReport } from '../src/models/SupportReport.js';
import { Notification } from '../src/models/Notification.js';
import { createPasswordResetRequestRateLimiter } from '../src/middleware/rateLimiter.js';
import { env } from '../src/config/env.js';

/**
 * Overnight missing-items batches 1–2 (real in-memory Mongo):
 * 1. password-reset request, 2. profile edit, 3. support my-reports,
 * 4. message readAt + unread count.
 */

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

let seq = 0;
async function createUser(
  role: 'farmer' | 'officer' | 'admin' = 'farmer',
  overrides: Record<string, unknown> = {},
) {
  seq += 1;
  const user = await User.create({
    name: `${role} user ${seq}`,
    email: `${role}-${seq}-${Math.random().toString(36).slice(2, 8)}@example.com`,
    passwordHash: 'not-a-real-hash',
    role,
    language: 'bn',
    district: 'Bogura',
    consent: { dataProcessing: true },
    officerApproved: role === 'officer',
    ...overrides,
  });
  const token = jwt.sign(
    { userId: user.id, role: user.role, email: user.email },
    env.JWT_SECRET,
  );
  return { user, token, id: user.id, email: user.email, auth: { Authorization: `Bearer ${token}` } };
}

async function createFarm(ownerId: string, district = 'Bogura') {
  return Farm.create({
    owner: ownerId,
    name: 'Test farm',
    location: { type: 'Point', coordinates: [89.37, 24.85] },
    district,
    upazila: 'Bogura Sadar',
    crop: { name: 'Rice' },
  });
}

describe('1. Password-reset request (POST /api/auth/password-reset-request)', () => {
  it('creates an admin-visible ticket for an existing account, with contact phone', async () => {
    const farmer = await createUser('farmer');
    const res = await request(app)
      .post('/api/auth/password-reset-request')
      .send({ email: farmer.email.toUpperCase(), phone: '01712345678' });
    expect(res.status).toBe(202);
    expect(res.body.success).toBe(true);

    const tickets = await SupportReport.find({ category: 'password_reset' });
    expect(tickets).toHaveLength(1);
    expect(String(tickets[0].user)).toBe(farmer.id);
    expect(tickets[0].email).toBe(farmer.email);
    expect(tickets[0].status).toBe('open');
    expect(tickets[0].message).toContain('01712345678');
  });

  it('same response for unknown email, and no ticket is created (no enumeration)', async () => {
    const farmer = await createUser('farmer');
    const known = await request(app)
      .post('/api/auth/password-reset-request')
      .send({ email: farmer.email });
    const unknown = await request(app)
      .post('/api/auth/password-reset-request')
      .send({ email: 'nobody-here@example.com' });
    expect(unknown.status).toBe(known.status);
    expect(unknown.body).toEqual(known.body);
    // Only the real account's ticket exists.
    expect(await SupportReport.countDocuments({})).toBe(1);
  });

  it('repeated requests reuse the open ticket instead of piling up duplicates', async () => {
    const farmer = await createUser('farmer');
    for (let i = 0; i < 3; i += 1) {
      const res = await request(app)
        .post('/api/auth/password-reset-request')
        .send({ email: farmer.email });
      expect(res.status).toBe(202);
    }
    expect(await SupportReport.countDocuments({ category: 'password_reset' })).toBe(1);

    // Once resolved, a fresh request opens a new ticket.
    await SupportReport.updateMany({}, { status: 'resolved' });
    await request(app).post('/api/auth/password-reset-request').send({ email: farmer.email });
    expect(await SupportReport.countDocuments({ category: 'password_reset' })).toBe(2);
  });

  it('rejects a malformed email with 400', async () => {
    const res = await request(app)
      .post('/api/auth/password-reset-request')
      .send({ email: 'not-an-email' });
    expect(res.status).toBe(400);
    expect(await SupportReport.countDocuments({})).toBe(0);
  });

  it('admin sees the ticket in the support inbox (category filter) and can reset via the existing endpoint', async () => {
    const farmer = await createUser('farmer');
    const admin = await createUser('admin');
    await request(app).post('/api/auth/password-reset-request').send({ email: farmer.email });

    const inbox = await request(app)
      .get('/api/admin/support-reports?category=password_reset')
      .set(admin.auth);
    expect(inbox.status).toBe(200);
    expect(inbox.body.data).toHaveLength(1);
    expect(inbox.body.data[0].category).toBe('password_reset');
    expect(inbox.body.data[0].email).toBe(farmer.email);
    expect(inbox.body.data[0].user.id).toBe(farmer.id);

    const reset = await request(app)
      .patch(`/api/admin/users/${farmer.id}/reset-password`)
      .set(admin.auth);
    expect(reset.status).toBe(200);
    expect(reset.body.data.temporaryPassword).toBeTruthy();
    expect(reset.body.data.mustChangePassword).toBe(true);
  });

  it('rate limiter caps requests per account + IP (429 after the budget)', async () => {
    const mini = express();
    mini.set('trust proxy', 1);
    mini.use(express.json());
    mini.post(
      '/password-reset-request',
      createPasswordResetRequestRateLimiter({ enforceInTest: true }),
      (_req, res) => {
        res.status(202).json({ success: true });
      },
    );
    for (let i = 0; i < 3; i += 1) {
      const res = await request(mini)
        .post('/password-reset-request')
        .send({ email: 'farmer@example.com' });
      expect(res.status).toBe(202);
    }
    const blocked = await request(mini)
      .post('/password-reset-request')
      .send({ email: 'farmer@example.com' });
    expect(blocked.status).toBe(429);
    // A different account from the same IP keeps its own budget.
    const other = await request(mini)
      .post('/password-reset-request')
      .send({ email: 'other@example.com' });
    expect(other.status).toBe(202);
  });
});

describe('2. Profile edit (PATCH /api/me)', () => {
  it('updates name/phone and stores the district canonical (alias + Bangla spellings)', async () => {
    const farmer = await createUser('farmer');
    const res = await request(app)
      .patch('/api/me')
      .set(farmer.auth)
      .send({ name: 'New Name', phone: '01712345678', district: 'Bogra' });
    expect(res.status).toBe(200);
    expect(res.body.data.user.name).toBe('New Name');
    expect(res.body.data.user.phone).toBe('01712345678');
    expect(res.body.data.user.district).toBe('Bogura'); // canonical, not the alias

    const bangla = await request(app)
      .patch('/api/me')
      .set(farmer.auth)
      .send({ district: 'ঢাকা' });
    expect(bangla.status).toBe(200);
    expect(bangla.body.data.user.district).toBe('Dhaka');
  });

  it('rejects an unknown district and an invalid phone', async () => {
    const farmer = await createUser('farmer');
    const badDistrict = await request(app)
      .patch('/api/me')
      .set(farmer.auth)
      .send({ district: 'Atlantis' });
    expect(badDistrict.status).toBe(400);

    const badPhone = await request(app)
      .patch('/api/me')
      .set(farmer.auth)
      .send({ phone: 'call-me' });
    expect(badPhone.status).toBe(400);

    const stored = await User.findById(farmer.id);
    expect(stored?.district).toBe('Bogura');
  });

  it('email and role are not editable (strict schema), empty body rejected, auth required', async () => {
    const farmer = await createUser('farmer');
    for (const body of [
      { email: 'new@example.com' },
      { role: 'admin' },
      { name: 'Ok Name', email: 'new@example.com' },
      {},
    ]) {
      const res = await request(app).patch('/api/me').set(farmer.auth).send(body);
      expect(res.status).toBe(400);
    }
    const stored = await User.findById(farmer.id);
    expect(stored?.email).toBe(farmer.email);
    expect(stored?.role).toBe('farmer');

    const anon = await request(app).patch('/api/me').send({ name: 'No Auth' });
    expect(anon.status).toBe(401);
  });

  it('farmer can clear phone/district; officer cannot clear district', async () => {
    const farmer = await createUser('farmer', { phone: '01712345678' });
    const cleared = await request(app)
      .patch('/api/me')
      .set(farmer.auth)
      .send({ phone: '', district: '' });
    expect(cleared.status).toBe(200);
    expect(cleared.body.data.user.phone).toBeUndefined();
    expect(cleared.body.data.user.district).toBeUndefined();

    const officer = await createUser('officer');
    const res = await request(app).patch('/api/me').set(officer.auth).send({ district: '' });
    expect(res.status).toBe(400);
    const stored = await User.findById(officer.id);
    expect(stored?.district).toBe('Bogura');
  });

  it('district change re-runs officer matching: farmer message reaches the new district officer', async () => {
    const farmer = await createUser('farmer'); // Bogura
    const dhakaOfficer = await createUser('officer', { district: 'Dhaka' });
    const farm = await createFarm(farmer.id, 'Dhaka');

    // Before: farmer profile district is Bogura; after moving to Dhaka the
    // canonical district on the profile matches the Dhaka officer/farm.
    const moved = await request(app)
      .patch('/api/me')
      .set(farmer.auth)
      .send({ district: 'ঢাকা' });
    expect(moved.body.data.user.district).toBe('Dhaka');

    const contact = await request(app)
      .get(`/api/farms/${farm.id}/officer-contact`)
      .set(farmer.auth);
    expect(contact.status).toBe(200);
    expect(contact.body.data.map((c: { id: string }) => c.id)).toContain(dhakaOfficer.id);
  });
});

describe('3. Support my-reports (GET /api/support/reports/mine)', () => {
  it('returns only own reports with status, newest first', async () => {
    const farmer = await createUser('farmer');
    const other = await createUser('farmer');
    await SupportReport.create({ user: farmer.id, category: 'app', message: 'first' });
    await SupportReport.create({
      user: farmer.id,
      category: 'weather',
      message: 'second',
      status: 'in_progress',
    });
    await SupportReport.create({ user: other.id, category: 'app', message: 'not mine' });

    const res = await request(app).get('/api/support/reports/mine').set(farmer.auth);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data.map((r: { message: string }) => r.message)).toEqual(['second', 'first']);
    expect(res.body.data[0].status).toBe('in_progress');

    const anon = await request(app).get('/api/support/reports/mine');
    expect(anon.status).toBe(401);
  });

  it('admin resolving a report creates a bell notification to the reporter (once)', async () => {
    const farmer = await createUser('farmer');
    const admin = await createUser('admin');
    const report = await SupportReport.create({
      user: farmer.id,
      category: 'app',
      message: 'app crashes',
    });

    const res = await request(app)
      .patch(`/api/admin/support-reports/${report.id}`)
      .set(admin.auth)
      .send({ status: 'resolved', adminNote: 'Fixed in the latest update' });
    expect(res.status).toBe(200);

    // Notification is fire-and-forget; poll briefly for it.
    let notifications = await Notification.find({ audience: 'user', userId: farmer.id });
    for (let i = 0; i < 20 && notifications.length === 0; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      notifications = await Notification.find({ audience: 'user', userId: farmer.id });
    }
    expect(notifications).toHaveLength(1);
    expect(notifications[0].link).toBe('/app/help');
    expect(notifications[0].body).toContain('Fixed in the latest update');

    // Re-saving while already resolved must not notify again.
    await request(app)
      .patch(`/api/admin/support-reports/${report.id}`)
      .set(admin.auth)
      .send({ status: 'resolved', adminNote: 'still fixed' });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(await Notification.countDocuments({ audience: 'user', userId: farmer.id })).toBe(1);

    // The reporter sees the resolved status + admin note in my-reports.
    const mine = await request(app).get('/api/support/reports/mine').set(farmer.auth);
    expect(mine.body.data[0].status).toBe('resolved');
    expect(mine.body.data[0].adminNote).toBe('still fixed');
  });
});

describe('4. Message readAt + unread count', () => {
  it('officer reply is unread for the farmer until the thread is opened', async () => {
    const farmer = await createUser('farmer');
    const officer = await createUser('officer');
    const farm = await createFarm(farmer.id);

    const sent = await request(app)
      .post(`/api/farms/${farm.id}/messages`)
      .set(officer.auth)
      .send({ body: 'Apply urea after rain' });
    expect(sent.status).toBe(201);
    expect(sent.body.data.readAt ?? null).toBeNull();

    const before = await request(app).get('/api/farms/messages/unread-count').set(farmer.auth);
    expect(before.status).toBe(200);
    expect(before.body.data.unreadCount).toBe(1);
    // The officer's own sent message is not unread for the officer.
    const officerCount = await request(app)
      .get('/api/farms/messages/unread-count')
      .set(officer.auth);
    expect(officerCount.body.data.unreadCount).toBe(0);

    const thread = await request(app).get(`/api/farms/${farm.id}/messages`).set(farmer.auth);
    expect(thread.status).toBe(200);
    expect(thread.body.data[0].readAt).toBeTruthy();

    const after = await request(app).get('/api/farms/messages/unread-count').set(farmer.auth);
    expect(after.body.data.unreadCount).toBe(0);
  });

  it('farmer message is unread for the assigned district officer until they open the thread', async () => {
    const farmer = await createUser('farmer');
    const officer = await createUser('officer');
    const farm = await createFarm(farmer.id);

    const sent = await request(app)
      .post(`/api/farms/${farm.id}/messages`)
      .set(farmer.auth)
      .send({ body: 'Leaves are yellowing' });
    expect(sent.status).toBe(201);
    expect(sent.body.data.officer).toBe(officer.id);

    const before = await request(app).get('/api/farms/messages/unread-count').set(officer.auth);
    expect(before.body.data.unreadCount).toBe(1);

    // Farmer re-opening their own thread does not clear the officer's unread.
    await request(app).get(`/api/farms/${farm.id}/messages`).set(farmer.auth);
    const still = await request(app).get('/api/farms/messages/unread-count').set(officer.auth);
    expect(still.body.data.unreadCount).toBe(1);

    await request(app).get(`/api/farms/${farm.id}/messages`).set(officer.auth);
    const after = await request(app).get('/api/farms/messages/unread-count').set(officer.auth);
    expect(after.body.data.unreadCount).toBe(0);

    const stored = await OfficerMessage.findOne({ farm: farm.id });
    expect(stored?.readAt).toBeTruthy();
  });

  it('admin unread count is 0 and admin thread reads mark nothing', async () => {
    const farmer = await createUser('farmer');
    const officer = await createUser('officer');
    const admin = await createUser('admin');
    const farm = await createFarm(farmer.id);
    await OfficerMessage.create({
      farm: farm.id,
      farmer: farmer.id,
      officer: officer.id,
      senderRole: 'officer',
      body: 'reply',
    });

    const count = await request(app).get('/api/farms/messages/unread-count').set(admin.auth);
    expect(count.body.data.unreadCount).toBe(0);

    await request(app).get(`/api/farms/${farm.id}/messages`).set(admin.auth);
    const farmerCount = await request(app)
      .get('/api/farms/messages/unread-count')
      .set(farmer.auth);
    expect(farmerCount.body.data.unreadCount).toBe(1);

    const anon = await request(app).get('/api/farms/messages/unread-count');
    expect(anon.status).toBe(401);
  });
});
