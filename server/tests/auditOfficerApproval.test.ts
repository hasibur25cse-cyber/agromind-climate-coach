import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { AuditLog } from '../src/models/AuditLog.js';

/**
 * Audit track A / issue 27: admin approving an officer did not actually
 * approve them, and two people with the same name could not both be
 * approved/registered.
 *
 * Root causes covered here:
 *  - approve/revoke/role-change used `user.save()`, which re-validates the
 *    WHOLE document. Legacy officer docs (created before consent /
 *    officerApproved / current enum values existed) fail validation, so
 *    approval returned 400 and the flag never flipped.
 *  - AuditLog.create ran after the save and its failure turned a successful
 *    approval into a 500 (admin retries, sees "already approved" confusion).
 *  - Pending officers were sorted newest-first, so with >1 page of officers
 *    a pending officer could be buried behind approved ones; the pending
 *    count also missed legacy docs where officerApproved is absent.
 *  - Same name + different emails must register and approve independently
 *    (unique is on email only).
 */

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
  vi.restoreAllMocks();
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase();
  }
  await User.init();
});

function tokenFor(user: { _id: unknown; role: string; email: string }): string {
  return jwt.sign({ userId: String(user._id), role: user.role, email: user.email }, env.JWT_SECRET);
}

async function createAdmin() {
  return User.create({
    name: 'Platform Admin',
    email: 'admin-audit27@example.com',
    passwordHash: await bcrypt.hash('admin-password-1', 4),
    role: 'admin',
    language: 'en',
    consent: { dataProcessing: true, acceptedAt: new Date() },
  });
}

async function registerOfficer(name: string, email: string) {
  const res = await request(app)
    .post('/api/auth/register')
    .send({
      name,
      email,
      password: 'officer-password-1',
      role: 'officer',
      language: 'bn',
      district: 'Bogura',
      consent: { dataProcessing: true },
    });
  expect(res.status).toBe(201);
  return res.body.data as { user: { id: string; officerApproved: boolean }; token: string };
}

describe('officer approval lifecycle (issue 27)', () => {
  it('register -> pending blocked -> admin approve -> officer routes open, list + /auth/me reflect it', async () => {
    const admin = await createAdmin();
    const officer = await registerOfficer('Rahim Uddin', 'rahim.officer@example.com');
    expect(officer.user.officerApproved).toBe(false);

    const blocked = await request(app)
      .get('/api/officer/farmers')
      .set('Authorization', `Bearer ${officer.token}`);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('OFFICER_NOT_APPROVED');

    const approve = await request(app)
      .patch(`/api/admin/users/${officer.user.id}/approve-officer`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(approve.status).toBe(200);
    expect(approve.body.data.user.officerApproved).toBe(true);

    // The officer's EXISTING token works immediately (no re-login needed).
    const farmers = await request(app)
      .get('/api/officer/farmers')
      .set('Authorization', `Bearer ${officer.token}`);
    expect(farmers.status).toBe(200);

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${officer.token}`);
    expect(me.status).toBe(200);
    expect(me.body.data.user.officerApproved).toBe(true);

    const list = await request(app)
      .get('/api/admin/users?role=officer')
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(list.status).toBe(200);
    const row = list.body.data.find((u: { id: string }) => u.id === officer.user.id);
    expect(row.officerApproved).toBe(true);
  });

  it('two officers with the SAME name and different emails both register and both get approved', async () => {
    const admin = await createAdmin();
    const first = await registerOfficer('Md. Sumon', 'sumon.one@example.com');
    const second = await registerOfficer('Md. Sumon', 'sumon.two@example.com');
    expect(first.user.id).not.toBe(second.user.id);

    for (const officer of [first, second]) {
      const approve = await request(app)
        .patch(`/api/admin/users/${officer.user.id}/approve-officer`)
        .set('Authorization', `Bearer ${tokenFor(admin)}`);
      expect(approve.status).toBe(200);
      expect(approve.body.data.user.officerApproved).toBe(true);

      const farmers = await request(app)
        .get('/api/officer/farmers')
        .set('Authorization', `Bearer ${officer.token}`);
      expect(farmers.status).toBe(200);
    }

    // Same email twice is still a conflict (unique is email, not name).
    const dup = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Md. Sumon',
        email: 'sumon.one@example.com',
        password: 'officer-password-1',
        role: 'officer',
        language: 'bn',
        district: 'Bogura',
        consent: { dataProcessing: true },
      });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_EXISTS');
  });

  it('approves a LEGACY officer doc that fails current full-document validation', async () => {
    const admin = await createAdmin();
    // Raw insert bypassing Mongoose: no consent subdoc, no officerApproved,
    // legacy language value, 1-char name — shapes an old account can have.
    const legacyId = new mongoose.Types.ObjectId();
    await User.collection.insertOne({
      _id: legacyId,
      name: 'A',
      email: 'legacy.officer@example.com',
      passwordHash: await bcrypt.hash('officer-password-1', 4),
      role: 'officer',
      language: 'bn-BD',
      district: 'Bogra',
      createdAt: new Date('2025-01-01T00:00:00Z'),
      updatedAt: new Date('2025-01-01T00:00:00Z'),
    } as never);

    const approve = await request(app)
      .patch(`/api/admin/users/${legacyId.toString()}/approve-officer`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(approve.status).toBe(200);
    expect(approve.body.data.user.officerApproved).toBe(true);

    const stored = await User.collection.findOne({ _id: legacyId });
    expect(stored?.officerApproved).toBe(true);

    const officerToken = tokenFor({
      _id: legacyId,
      role: 'officer',
      email: 'legacy.officer@example.com',
    });
    const farmers = await request(app)
      .get('/api/officer/farmers')
      .set('Authorization', `Bearer ${officerToken}`);
    expect(farmers.status).toBe(200);

    // Revoke + role change must also work on the legacy doc.
    const revoke = await request(app)
      .patch(`/api/admin/users/${legacyId.toString()}/revoke-officer`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(revoke.status).toBe(200);
    expect(revoke.body.data.user.officerApproved).toBe(false);

    const roleChange = await request(app)
      .patch(`/api/admin/users/${legacyId.toString()}/role`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ role: 'farmer' });
    expect(roleChange.status).toBe(200);
    expect(roleChange.body.data.user.role).toBe('farmer');
  });

  it('approval still succeeds (200) when the audit-log write fails', async () => {
    const admin = await createAdmin();
    const officer = await registerOfficer('Audit Fail Officer', 'audit.fail@example.com');
    vi.spyOn(AuditLog, 'create').mockRejectedValueOnce(new Error('audit store down'));

    const approve = await request(app)
      .patch(`/api/admin/users/${officer.user.id}/approve-officer`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(approve.status).toBe(200);
    expect(approve.body.data.user.officerApproved).toBe(true);

    const stored = await User.findById(officer.user.id).lean();
    expect(stored?.officerApproved).toBe(true);
  });

  it('pending officers come first across pages and legacy pending officers are counted', async () => {
    const admin = await createAdmin();
    // 21 approved officers, all newer than the pending ones.
    for (let i = 0; i < 21; i += 1) {
      await User.create({
        name: `Approved Officer ${i}`,
        email: `approved${i}@example.com`,
        passwordHash: 'not-used',
        role: 'officer',
        language: 'en',
        district: 'Bogura',
        officerApproved: true,
        consent: { dataProcessing: true, acceptedAt: new Date() },
      });
    }
    // One pending officer (explicit false) and one legacy pending (field absent).
    await User.collection.insertOne({
      _id: new mongoose.Types.ObjectId(),
      name: 'Old Pending Officer',
      email: 'old.pending@example.com',
      passwordHash: 'not-used',
      role: 'officer',
      language: 'bn',
      district: 'Bogura',
      officerApproved: false,
      consent: { dataProcessing: true, acceptedAt: new Date() },
      createdAt: new Date('2025-06-01T00:00:00Z'),
      updatedAt: new Date('2025-06-01T00:00:00Z'),
    } as never);
    await User.collection.insertOne({
      _id: new mongoose.Types.ObjectId(),
      name: 'Legacy Pending Officer',
      email: 'legacy.pending@example.com',
      passwordHash: 'not-used',
      role: 'officer',
      language: 'bn',
      district: 'Bogura',
      consent: { dataProcessing: true, acceptedAt: new Date() },
      createdAt: new Date('2025-05-01T00:00:00Z'),
      updatedAt: new Date('2025-05-01T00:00:00Z'),
    } as never);

    const page1 = await request(app)
      .get('/api/admin/users?role=officer&page=1&limit=20')
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(page1.status).toBe(200);
    const firstTwo = page1.body.data.slice(0, 2).map((u: { email: string }) => u.email);
    expect(firstTwo).toContain('old.pending@example.com');
    expect(firstTwo).toContain('legacy.pending@example.com');

    const stats = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(stats.status).toBe(200);
    expect(stats.body.data.users.pendingOfficers).toBe(2);
  });

  it('register and login still succeed when the audit-log write fails', async () => {
    vi.spyOn(AuditLog, 'create').mockRejectedValue(new Error('audit store down'));

    const officer = await registerOfficer('Audit Down Officer', 'audit.down@example.com');
    expect(officer.user.officerApproved).toBe(false);

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'audit.down@example.com', password: 'officer-password-1' });
    expect(login.status).toBe(200);
    expect(login.body.data.user.email).toBe('audit.down@example.com');
  });

  it('role change farmer -> officer starts unapproved; approving then works; officer -> farmer clears approval', async () => {
    const admin = await createAdmin();
    const farmer = await User.create({
      name: 'Promoted Farmer',
      email: 'promoted@example.com',
      passwordHash: 'not-used',
      role: 'farmer',
      language: 'bn',
      district: 'Bogura',
      consent: { dataProcessing: true, acceptedAt: new Date() },
    });

    const promote = await request(app)
      .patch(`/api/admin/users/${farmer.id}/role`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ role: 'officer' });
    expect(promote.status).toBe(200);
    expect(promote.body.data.user.officerApproved).toBe(false);

    const approve = await request(app)
      .patch(`/api/admin/users/${farmer.id}/approve-officer`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(approve.status).toBe(200);
    expect(approve.body.data.user.officerApproved).toBe(true);

    const demote = await request(app)
      .patch(`/api/admin/users/${farmer.id}/role`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`)
      .send({ role: 'farmer' });
    expect(demote.status).toBe(200);
    expect(demote.body.data.user.officerApproved).toBe(false);
  });
});
