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
 * Password reset, step 1 (admin-assisted): a farmer who forgets their
 * password was permanently locked out — no self-service reset, and no
 * admin/officer reset either. This suite covers the server half:
 *  - PATCH /api/admin/users/:id/reset-password (admin only, server-generated
 *    temporary password shown once, mustChangePassword = true, audit log)
 *  - POST /api/auth/change-password (current password verified, register
 *    rules for the new one, clears mustChangePassword, audit log)
 *  - login/me always carry an explicit mustChangePassword boolean, including
 *    legacy documents that predate the field.
 */

let mongoServer: MongoMemoryServer;

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
}, 300000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
}, 60000);

// Explicit hook timeout: dropDatabase under full-suite parallel load can
// exceed vitest's 10s default hook timeout (observed in the full run).
beforeEach(async () => {
  vi.restoreAllMocks();
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase();
  }
  await User.init();
}, 60000);

function tokenFor(user: { _id: unknown; role: string; email: string }): string {
  return jwt.sign(
    { userId: String(user._id), role: user.role, email: user.email },
    env.JWT_SECRET,
  );
}

async function createUser(
  overrides: Partial<{
    name: string;
    email: string;
    password: string;
    role: 'farmer' | 'officer' | 'admin';
    officerApproved: boolean;
  }> = {},
) {
  const password = overrides.password ?? 'farmer-password-1';
  const user = await User.create({
    name: overrides.name ?? 'Rahim Mia',
    email: overrides.email ?? 'rahim.farmer@example.com',
    passwordHash: await bcrypt.hash(password, 4),
    role: overrides.role ?? 'farmer',
    language: 'bn',
    district: 'Bogura',
    officerApproved: overrides.officerApproved ?? false,
    consent: { dataProcessing: true, acceptedAt: new Date() },
  });
  return { user, password };
}

async function login(email: string, password: string) {
  return request(app).post('/api/auth/login').send({ email, password });
}

describe('admin password reset + forced change', () => {
  it('non-admins cannot reset a password (farmer 403, officer 403, anonymous 401)', async () => {
    const { user: farmer } = await createUser();
    const { user: otherFarmer } = await createUser({
      name: 'Other Farmer',
      email: 'other.farmer@example.com',
    });
    const { user: officer } = await createUser({
      name: 'Field Officer',
      email: 'officer@example.com',
      role: 'officer',
      officerApproved: true,
    });

    for (const actor of [otherFarmer, officer]) {
      const res = await request(app)
        .patch(`/api/admin/users/${farmer.id}/reset-password`)
        .set('Authorization', `Bearer ${tokenFor(actor)}`);
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }

    const anon = await request(app).patch(
      `/api/admin/users/${farmer.id}/reset-password`,
    );
    expect(anon.status).toBe(401);

    // Nothing changed: original password still works, flag still false.
    const res = await login(farmer.email, 'farmer-password-1');
    expect(res.status).toBe(200);
    expect(res.body.data.user.mustChangePassword).toBe(false);
  });

  it('admin reset: temp password logs in with flag true, old password fails, audit written without the secret', async () => {
    const { user: admin } = await createUser({
      name: 'Platform Admin',
      email: 'admin@example.com',
      role: 'admin',
    });
    const { user: farmer, password: oldPassword } = await createUser();

    const reset = await request(app)
      .patch(`/api/admin/users/${farmer.id}/reset-password`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(reset.status).toBe(200);
    expect(reset.headers['cache-control']).toContain('no-store');
    const temporaryPassword = reset.body.data.temporaryPassword as string;
    expect(typeof temporaryPassword).toBe('string');
    expect(temporaryPassword.length).toBeGreaterThanOrEqual(12);
    expect(temporaryPassword).not.toBe(oldPassword);
    expect(reset.body.data.mustChangePassword).toBe(true);
    expect(reset.body.data.selfReset).toBe(false);
    expect(reset.body.data.user.mustChangePassword).toBe(true);
    // The plain password is never echoed back inside the user object.
    expect(JSON.stringify(reset.body.data.user)).not.toContain(temporaryPassword);

    // Stored value is a bcrypt hash of the temp password, flag persisted.
    const stored = await User.findById(farmer.id).select('+passwordHash').lean();
    expect(stored?.mustChangePassword).toBe(true);
    expect(stored?.passwordHash).not.toBe(temporaryPassword);
    expect(await bcrypt.compare(temporaryPassword, stored!.passwordHash!)).toBe(true);

    // Old password is dead; temp password logs in and surfaces the flag.
    expect((await login(farmer.email, oldPassword)).status).toBe(401);
    const tempLogin = await login(farmer.email, temporaryPassword);
    expect(tempLogin.status).toBe(200);
    expect(tempLogin.body.data.user.mustChangePassword).toBe(true);

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${tempLogin.body.data.token}`);
    expect(me.status).toBe(200);
    expect(me.body.data.user.mustChangePassword).toBe(true);

    // Audit: who reset whom — and the temp password appears nowhere in it.
    const audits = await AuditLog.find({ action: 'password_reset_by_admin' }).lean();
    expect(audits).toHaveLength(1);
    expect(audits[0].actor).toBe(admin.id);
    expect(audits[0].entity).toBe('user');
    expect(audits[0].entityId).toBe(farmer.id);
    expect(JSON.stringify(audits)).not.toContain(temporaryPassword);
  });

  it('change-password: wrong current fails and keeps the flag; correct change clears it and rotates the password', async () => {
    const { user: admin } = await createUser({
      name: 'Platform Admin',
      email: 'admin@example.com',
      role: 'admin',
    });
    const { user: farmer } = await createUser();

    const reset = await request(app)
      .patch(`/api/admin/users/${farmer.id}/reset-password`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    const temporaryPassword = reset.body.data.temporaryPassword as string;
    const tempLogin = await login(farmer.email, temporaryPassword);
    const token = tempLogin.body.data.token as string;

    const wrong = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'not-the-temp-password', newPassword: 'my-new-password-1' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe('WRONG_CURRENT_PASSWORD');
    expect((await User.findById(farmer.id).lean())?.mustChangePassword).toBe(true);

    // Keeping the admin-seen temp password must not clear the flag.
    const same = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: temporaryPassword, newPassword: temporaryPassword });
    expect(same.status).toBe(400);
    expect(same.body.error.code).toBe('SAME_PASSWORD');

    // Register rule applies to the new password (minimum 8 characters).
    const short = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: temporaryPassword, newPassword: 'short' });
    expect(short.status).toBe(400);
    expect(short.body.error.code).toBe('VALIDATION_ERROR');

    const changed = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: temporaryPassword, newPassword: 'my-new-password-1' });
    expect(changed.status).toBe(200);
    expect(changed.body.data.user.mustChangePassword).toBe(false);
    expect((await User.findById(farmer.id).lean())?.mustChangePassword).toBe(false);

    // Temp password is dead, new password works, flag gone from login + me.
    expect((await login(farmer.email, temporaryPassword)).status).toBe(401);
    const newLogin = await login(farmer.email, 'my-new-password-1');
    expect(newLogin.status).toBe(200);
    expect(newLogin.body.data.user.mustChangePassword).toBe(false);
    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${newLogin.body.data.token}`);
    expect(me.body.data.user.mustChangePassword).toBe(false);

    const audits = await AuditLog.find({ action: 'password_change' }).lean();
    expect(audits).toHaveLength(1);
    expect(audits[0].actor).toBe(farmer.id);
    expect(audits[0].entityId).toBe(farmer.id);
    expect((audits[0].meta as { forcedChange?: boolean })?.forcedChange).toBe(true);
  });

  it('change-password works without a forced flag, and requires authentication', async () => {
    const { user: farmer, password } = await createUser();

    const anon = await request(app)
      .post('/api/auth/change-password')
      .send({ currentPassword: password, newPassword: 'another-password-1' });
    expect(anon.status).toBe(401);

    const res = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${tokenFor(farmer)}`)
      .send({ currentPassword: password, newPassword: 'another-password-1' });
    expect(res.status).toBe(200);
    expect(res.body.data.user.mustChangePassword).toBe(false);
    expect((await login(farmer.email, password)).status).toBe(401);
    expect((await login(farmer.email, 'another-password-1')).status).toBe(200);
  });

  it('admin may reset their own password, flagged as selfReset', async () => {
    const { user: admin, password } = await createUser({
      name: 'Platform Admin',
      email: 'admin@example.com',
      role: 'admin',
    });

    const reset = await request(app)
      .patch(`/api/admin/users/${admin.id}/reset-password`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(reset.status).toBe(200);
    expect(reset.body.data.selfReset).toBe(true);
    const temporaryPassword = reset.body.data.temporaryPassword as string;

    expect((await login(admin.email, password)).status).toBe(401);
    const tempLogin = await login(admin.email, temporaryPassword);
    expect(tempLogin.status).toBe(200);
    expect(tempLogin.body.data.user.mustChangePassword).toBe(true);

    const audits = await AuditLog.find({ action: 'password_reset_by_admin' }).lean();
    expect((audits[0].meta as { selfReset?: boolean })?.selfReset).toBe(true);
  });

  it('reset of an unknown or malformed id fails cleanly', async () => {
    const { user: admin } = await createUser({
      name: 'Platform Admin',
      email: 'admin@example.com',
      role: 'admin',
    });
    const missing = await request(app)
      .patch(`/api/admin/users/${new mongoose.Types.ObjectId().toString()}/reset-password`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(missing.status).toBe(404);

    const malformed = await request(app)
      .patch('/api/admin/users/not-an-id/reset-password')
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe('INVALID_ID');
  });

  it('legacy account without mustChangePassword: login reports false, reset + change still work', async () => {
    const { user: admin } = await createUser({
      name: 'Platform Admin',
      email: 'admin@example.com',
      role: 'admin',
    });
    // Raw insert bypassing Mongoose: no consent subdoc, no mustChangePassword,
    // legacy language value — shapes an old account can have. A save()-based
    // reset/change would fail full-document validation on this doc.
    const legacyId = new mongoose.Types.ObjectId();
    await User.collection.insertOne({
      _id: legacyId,
      name: 'Legacy Farmer',
      email: 'legacy.farmer@example.com',
      passwordHash: await bcrypt.hash('legacy-password-1', 4),
      role: 'farmer',
      language: 'bn-BD',
      district: 'Bogra',
      createdAt: new Date('2025-01-01T00:00:00Z'),
      updatedAt: new Date('2025-01-01T00:00:00Z'),
    } as never);

    const legacyLogin = await login('legacy.farmer@example.com', 'legacy-password-1');
    expect(legacyLogin.status).toBe(200);
    expect(legacyLogin.body.data.user.mustChangePassword).toBe(false);

    const reset = await request(app)
      .patch(`/api/admin/users/${legacyId.toString()}/reset-password`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(reset.status).toBe(200);
    const temporaryPassword = reset.body.data.temporaryPassword as string;

    const tempLogin = await login('legacy.farmer@example.com', temporaryPassword);
    expect(tempLogin.status).toBe(200);
    expect(tempLogin.body.data.user.mustChangePassword).toBe(true);

    const changed = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${tempLogin.body.data.token}`)
      .send({ currentPassword: temporaryPassword, newPassword: 'legacy-new-password-1' });
    expect(changed.status).toBe(200);
    expect(changed.body.data.user.mustChangePassword).toBe(false);
  });

  it('reset and change still succeed when the audit-log write fails', async () => {
    const { user: admin } = await createUser({
      name: 'Platform Admin',
      email: 'admin@example.com',
      role: 'admin',
    });
    const { user: farmer } = await createUser();
    vi.spyOn(AuditLog, 'create').mockRejectedValue(new Error('audit store down'));

    const reset = await request(app)
      .patch(`/api/admin/users/${farmer.id}/reset-password`)
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(reset.status).toBe(200);
    const temporaryPassword = reset.body.data.temporaryPassword as string;

    const tempLogin = await login(farmer.email, temporaryPassword);
    expect(tempLogin.status).toBe(200);

    const changed = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${tempLogin.body.data.token}`)
      .send({ currentPassword: temporaryPassword, newPassword: 'after-audit-failure-1' });
    expect(changed.status).toBe(200);
    expect(changed.body.data.user.mustChangePassword).toBe(false);
  });
});
