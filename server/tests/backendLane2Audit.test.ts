import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { env, envSchema } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { PushSubscription } from '../src/models/PushSubscription.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { createDeleteAccountRateLimiter } from '../src/middleware/rateLimiter.js';
import { Farm } from '../src/models/Farm.js';
import { getAccessibleFarm } from '../src/services/farmAccess.js';

const baseEnv = {
  MONGODB_URI: 'mongodb://127.0.0.1:27017/x',
  JWT_SECRET: 'a-secret-that-is-long-enough-1234',
};

describe('backend lane 2 audit regressions', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('blank ADMIN_PASSWORD means not-configured, not a boot crash', () => {
    const parsed = envSchema.parse({ ...baseEnv, ADMIN_PASSWORD: '', ADMIN_EMAIL: '' });
    expect(parsed.ADMIN_PASSWORD).toBeUndefined();
    expect(parsed.ADMIN_EMAIL).toBeUndefined();
  });

  it('whitespace-only JWT_SECRET / MONGODB_URI are rejected, padded values trimmed', () => {
    expect(envSchema.safeParse({ ...baseEnv, JWT_SECRET: '                ' }).success).toBe(false);
    expect(envSchema.safeParse({ ...baseEnv, MONGODB_URI: '   ' }).success).toBe(false);
    const parsed = envSchema.parse({ ...baseEnv, JWT_SECRET: `  ${baseEnv.JWT_SECRET}  ` });
    expect(parsed.JWT_SECRET).toBe(baseEnv.JWT_SECRET);
  });

  it('push subscribe rejects loopback/private/metadata endpoints (SSRF)', async () => {
    const user = {
      id: '65f1a2b3c4d5e6f7a8b9c0d1', role: 'farmer', email: 'f@agromind.local',
      toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0d1' }),
    };
    vi.spyOn(User, 'findById').mockResolvedValue(user as never);
    const token = jwt.sign({ userId: user.id, role: 'farmer', email: user.email }, env.JWT_SECRET);
    for (const endpoint of [
      'https://169.254.169.254/latest/meta-data/',
      'https://localhost:5000/internal',
      'https://127.0.0.1/push',
      'https://10.0.0.5/push',
      'https://[::1]/push',
      'https://metadata/push',
    ]) {
      const res = await request(app)
        .post('/api/push/subscribe')
        .set('Authorization', `Bearer ${token}`)
        .send({ endpoint, keys: { p256dh: 'k', auth: 'a' } });
      expect(res.status, endpoint).toBe(400);
    }
    // A real public push-service endpoint still passes validation.
    vi.spyOn(PushSubscription, 'findOneAndUpdate').mockResolvedValue({} as never);
    vi.spyOn(PushSubscription, 'find').mockReturnValue({
      sort: () => ({ select: () => ({ lean: () => Promise.resolve([{ _id: 's1' }]) }) }),
    } as never);
    const ok = await request(app)
      .post('/api/push/subscribe')
      .set('Authorization', `Bearer ${token}`)
      .send({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'k', auth: 'a' } });
    expect(ok.status).toBe(200);
  });

  it('error handler maps body-parser 4xx and URIError to client errors, bare SyntaxError to 500', () => {
    const run = (err: unknown) => {
      const res = {
        headersSent: false, statusCode: 0, body: undefined as unknown,
        status(code: number) { this.statusCode = code; return this; },
        json(payload: unknown) { this.body = payload; return this; },
        end() { return this; },
      };
      errorHandler(err, { id: 'r1', url: '/x', method: 'POST' } as never, res as never, (() => undefined) as never);
      return res;
    };
    expect(run(Object.assign(new Error('bad charset'), { type: 'charset.unsupported', status: 415 })).statusCode).toBe(415);
    expect(run(new URIError('URI malformed')).statusCode).toBe(400);
    expect(run(new SyntaxError('bug in app code')).statusCode).toBe(500);
    const parseErr = Object.assign(new SyntaxError('bad json'), { type: 'entity.parse.failed', status: 400, body: '{' });
    expect(run(parseErr).statusCode).toBe(400);
  });

  it('account-delete limiter counts failures only (5 per window, then 429)', async () => {
    const mini = express();
    mini.use(express.json());
    let fail = true;
    mini.delete('/me', createDeleteAccountRateLimiter({ enforceInTest: true }), (_req, res) => {
      res.status(fail ? 400 : 200).json({ success: !fail });
    });
    for (let i = 0; i < 5; i += 1) {
      expect((await request(mini).delete('/me').send({})).status).toBe(400);
    }
    expect((await request(mini).delete('/me').send({})).status).toBe(429);
    void fail;
  });

  it('officer who owns a farm (role changed after creation) can still read it', async () => {
    const farm = {
      owner: { toString: () => 'user-1' }, district: 'Dhaka',
      assignedOfficer: null,
    };
    vi.spyOn(Farm, 'findById').mockResolvedValue(farm as never);
    const req = {
      user: { id: 'user-1', role: 'officer', district: 'Bogura', officerApproved: true },
    } as never;
    await expect(getAccessibleFarm(req, 'farm-1')).resolves.toBe(farm);
    const stranger = {
      user: { id: 'user-2', role: 'officer', district: 'Bogura', officerApproved: true },
    } as never;
    await expect(getAccessibleFarm(stranger, 'farm-1')).rejects.toMatchObject({ statusCode: 403 });
  });

  it('register rejects whitespace-only name and over-long phone; login trims email and caps password', async () => {
    const badName = await request(app).post('/api/auth/register').send({
      name: '   ', email: 'a@b.com', password: 'password123',
      consent: { dataProcessing: true },
    });
    expect(badName.status).toBe(400);

    const badPhone = await request(app).post('/api/auth/register').send({
      name: 'Rahim Uddin', email: 'a@b.com', password: 'password123',
      phone: '0'.repeat(31), consent: { dataProcessing: true },
    });
    expect(badPhone.status).toBe(400);

    const hugePassword = await request(app).post('/api/auth/login').send({
      email: 'a@b.com', password: 'x'.repeat(1025),
    });
    expect(hugePassword.status).toBe(400);

    const findOne = vi.spyOn(User, 'findOne').mockReturnValue({
      select: () => Promise.resolve(null),
    } as never);
    const padded = await request(app).post('/api/auth/login').send({
      email: '  A@B.com ', password: 'password123',
    });
    expect(padded.status).toBe(401);
    expect(findOne).toHaveBeenCalledWith({ email: 'a@b.com' });
  });
});
