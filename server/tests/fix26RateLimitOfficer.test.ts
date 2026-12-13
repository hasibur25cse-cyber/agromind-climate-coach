import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import {
  AUTH_WINDOW_MS,
  createLoginIpRateLimiter,
  createLoginRateLimiter,
} from '../src/middleware/rateLimiter.js';
import { districtsMatch, resolveDistrict } from '../src/services/districtScope.js';

/**
 * Regression tests for fix track A (#26 login rate limit, #20/#21/#22/#24
 * officer district flow). See docs/FIX_PLAN_2026-12-13.md.
 */

describe('#26 login rate limiter isolation', () => {
  function loginApp() {
    const testApp = express();
    testApp.set('trust proxy', 1);
    testApp.use(express.json());
    testApp.post(
      '/login',
      createLoginIpRateLimiter({ enforceInTest: true }),
      createLoginRateLimiter({ enforceInTest: true }),
      (req, res) => {
        if (req.body.password === 'correct-password') {
          res.status(200).json({ success: true });
        } else {
          res.status(401).json({ success: false });
        }
      },
    );
    return testApp;
  }

  it('lockout window never exceeds 30 seconds', () => {
    expect(AUTH_WINDOW_MS).toBeLessThanOrEqual(30_000);
  });

  it('account A hitting the limit does not block account B from the same IP', async () => {
    const testApp = loginApp();
    for (let i = 0; i < 5; i += 1) {
      const res = await request(testApp)
        .post('/login')
        .send({ email: 'a@example.com', password: 'wrong-password' });
      expect(res.status).toBe(401);
    }
    const limited = await request(testApp)
      .post('/login')
      .send({ email: 'a@example.com', password: 'correct-password' });
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('TOO_MANY_REQUESTS');
    expect(limited.body.error.retryAfterSeconds).toBeGreaterThan(0);
    expect(limited.body.error.retryAfterSeconds).toBeLessThanOrEqual(30);

    // Same IP, different account: completely unaffected.
    const other = await request(testApp)
      .post('/login')
      .send({ email: 'b@example.com', password: 'correct-password' });
    expect(other.status).toBe(200);
    const otherFail = await request(testApp)
      .post('/login')
      .send({ email: 'b@example.com', password: 'wrong-password' });
    expect(otherFail.status).toBe(401);
  });

  it('successful logins do not count toward the limit', async () => {
    const testApp = loginApp();
    for (let i = 0; i < 10; i += 1) {
      const res = await request(testApp)
        .post('/login')
        .send({ email: 'a@example.com', password: 'correct-password' });
      expect(res.status).toBe(200);
    }
  });

  it('many simultaneous users from one IP can all log in', async () => {
    const testApp = loginApp();
    const results = await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        request(testApp)
          .post('/login')
          .send({ email: `user${i}@example.com`, password: 'correct-password' }),
      ),
    );
    expect(results.every((res) => res.status === 200)).toBe(true);
  });
});

describe('district spelling normalisation (#21/#22/#24)', () => {
  it('legacy and Bangla spellings resolve to the canonical district', () => {
    expect(resolveDistrict('Bogra')?.canonical).toBe('Bogura');
    expect(resolveDistrict(' barisal ')?.canonical).toBe('Barishal');
    expect(resolveDistrict('Comilla')?.canonical).toBe('Cumilla');
    expect(resolveDistrict('Chattogram')?.canonical).toBe('Chittagong');
    expect(resolveDistrict('বগুড়া')?.canonical).toBe('Bogura');
    expect(resolveDistrict("Cox's Bazar")?.canonical).toBe('CoxsBazar');
    expect(districtsMatch('Bogra', 'Bogura')).toBe(true);
    expect(districtsMatch('Khulna', 'Bogura')).toBe(false);
  });
});

describe('officer flow integration (#20/#21/#22/#24)', () => {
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
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
  });

  function tokenFor(user: { _id: unknown; role: string; email: string }): string {
    return jwt.sign(
      { userId: String(user._id), role: user.role, email: user.email },
      env.JWT_SECRET,
    );
  }

  async function createUser(options: {
    name: string;
    email: string;
    role: 'farmer' | 'officer';
    district?: string;
    officerApproved?: boolean;
  }) {
    return User.create({
      name: options.name,
      email: options.email,
      passwordHash: 'not-used-in-this-test',
      role: options.role,
      language: 'en',
      district: options.district,
      officerApproved: options.officerApproved ?? false,
      consent: { dataProcessing: true, acceptedAt: new Date() },
    });
  }

  it('farmer message reaches the same-district officer inbox despite legacy spelling', async () => {
    const farmer = await createUser({
      name: 'Bogura Farmer',
      email: 'farmer-fix26@example.com',
      role: 'farmer',
      district: 'Bogura',
    });
    // Officer registered with the legacy spelling "Bogra".
    const officer = await createUser({
      name: 'Bogra Officer',
      email: 'officer-fix26@example.com',
      role: 'officer',
      district: 'Bogra',
      officerApproved: true,
    });
    const farm = await Farm.create({
      owner: farmer.id,
      name: 'Bogura Paddy',
      location: { type: 'Point', coordinates: [89.37, 24.85] },
      district: 'Bogura',
      upazila: 'Shibganj',
      crop: { name: 'Boro rice', stage: 'sowing' },
    });
    const farmerToken = tokenFor(farmer);
    const officerToken = tokenFor(officer);

    // Farmer can see the district officer as a contact (#24).
    const contact = await request(app)
      .get(`/api/farms/${farm.id}/officer-contact`)
      .set('Authorization', `Bearer ${farmerToken}`);
    expect(contact.status).toBe(200);
    expect(contact.body.data.map((c: { id: string }) => c.id)).toContain(officer.id);

    // Farmer sends a message (#22).
    const sent = await request(app)
      .post(`/api/farms/${farm.id}/messages`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ body: 'পাতায় দাগ দেখা যাচ্ছে' });
    expect(sent.status).toBe(201);
    expect(sent.body.data.officer).toBe(officer.id);

    // It appears in the officer inbox, and the officer can open + reply.
    const threads = await request(app)
      .get('/api/officer/message-threads')
      .set('Authorization', `Bearer ${officerToken}`);
    expect(threads.status).toBe(200);
    expect(threads.body.data).toHaveLength(1);
    expect(threads.body.data[0].farmId).toBe(farm.id);
    expect(threads.body.data[0].messageCount).toBe(1);

    const thread = await request(app)
      .get(`/api/farms/${farm.id}/messages`)
      .set('Authorization', `Bearer ${officerToken}`);
    expect(thread.status).toBe(200);
    expect(thread.body.data).toHaveLength(1);

    const reply = await request(app)
      .post(`/api/farms/${farm.id}/messages`)
      .set('Authorization', `Bearer ${officerToken}`)
      .send({ body: 'ছবি পাঠান, দেখে বলছি' });
    expect(reply.status).toBe(201);

    // Officer area resolves to the canonical district with the farm (#21).
    const area = await request(app)
      .get('/api/officer/area-risk')
      .set('Authorization', `Bearer ${officerToken}`);
    expect(area.status).toBe(200);
    expect(area.body.data.district).toBe('Bogura');
    expect(area.body.data.totalFarms).toBe(1);
    for (const level of ['high', 'moderate', 'low', 'unknown']) {
      expect(typeof area.body.data.farmsAtRisk[level]).toBe('number');
    }

    const farmers = await request(app)
      .get('/api/officer/farmers')
      .set('Authorization', `Bearer ${officerToken}`);
    expect(farmers.status).toBe(200);
    expect(farmers.body.data).toHaveLength(1);
    expect(farmers.body.data[0].farmer.id).toBe(farmer.id);
  });

  it('officer analytics stats are always numeric, including 0 for an empty district', async () => {
    const officer = await createUser({
      name: 'Sylhet Officer',
      email: 'sylhet-officer@example.com',
      role: 'officer',
      district: 'Sylhet',
      officerApproved: true,
    });
    const res = await request(app)
      .get('/api/officer/analytics')
      .set('Authorization', `Bearer ${tokenFor(officer)}`);
    expect(res.status).toBe(200);
    expect(res.body.data.scopeDistrict).toBe('Sylhet');
    for (const value of Object.values(res.body.data.totals)) {
      expect(typeof value).toBe('number');
    }
    expect(res.body.data.totals).toMatchObject({ farms: 0, farmers: 0, highRiskFarms: 0 });
    for (const value of Object.values(res.body.data.program)) {
      expect(typeof value).toBe('number');
    }
    expect(res.body.data.program.farmerMessages).toBe(0);
    expect(res.body.data.program.adviceGiven).toBe(0);
  });

  it('officer registration requires a recognised district and stores it canonically', async () => {
    const missing = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'No District Officer',
        email: 'nodistrict-officer@example.com',
        password: 'password123',
        role: 'officer',
        language: 'bn',
        consent: { dataProcessing: true },
      });
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('DISTRICT_REQUIRED');

    const legacy = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Legacy Officer',
        email: 'legacy-officer@example.com',
        password: 'password123',
        role: 'officer',
        language: 'bn',
        district: 'Bogra',
        consent: { dataProcessing: true },
      });
    expect(legacy.status).toBe(201);
    expect(legacy.body.data.user.district).toBe('Bogura');
  });
});
