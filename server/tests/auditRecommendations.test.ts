import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { ChunkEmbeddingCache } from '../src/services/ragUpgrades.js';
import { buildDataQuality } from '../src/services/observability.js';
import { CAPABILITIES } from '../src/services/capabilities.js';
import {
  communityWriteRateLimiter,
  supportWriteRateLimiter,
} from '../src/middleware/rateLimiter.js';

let mongoServer: MongoMemoryServer;
beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
}, 300000);
afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
}, 60000);

describe('audit recommendations', () => {
  it('reranker chunk-embedding cache hits and evicts bounded LRU', async () => {
    const cache = new ChunkEmbeddingCache(2);
    let calls = 0;
    const embed = async () => { calls += 1; return [calls]; };
    expect(await cache.getOrEmbed('a', embed)).toEqual([1]);
    expect(await cache.getOrEmbed('a', embed)).toEqual([1]); // hit, no re-embed
    await cache.getOrEmbed('b', embed);
    await cache.getOrEmbed('c', embed); // evicts a (oldest after b? a was refreshed, b oldest)
    expect(cache.size).toBe(2);
    expect(calls).toBe(3);
    const nullCache = new ChunkEmbeddingCache(2);
    expect(await nullCache.getOrEmbed('x', async () => null)).toBeNull();
    expect(nullCache.size).toBe(0); // failures never cached
  });

  it('data-quality checks are computed from shipped data', () => {
    const dq = buildDataQuality();
    const districts = dq.checks.find((c) => c.id === 'districts-64');
    expect(districts?.status).toBe('pass');
    expect(districts?.detail).toContain('64 districts, 503 upazilas');
    const stamped = dq.checks.find((c) => c.id === 'market-snapshot-stamped');
    expect(stamped?.status).toBe('pass');
    expect(stamped?.detail).toMatch(/^\d+\/\d+ entries fully stamped$/);
  });

  it('opentelemetry capability is labelled API only, no exporter', () => {
    const otel = CAPABILITIES.find((c) => c.id === 'opentelemetry');
    expect(otel?.name).toContain('API only');
    expect(otel?.honestNote).toContain('no exporter bundled');
  });

  it('community/support write limiters exist as middleware', () => {
    expect(typeof communityWriteRateLimiter).toBe('function');
    expect(typeof supportWriteRateLimiter).toBe('function');
  });

  it('password change revokes old tokens, new token works', async () => {
    const app = createApp();
    const email = `revoke-${Date.now()}@example.com`;
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Revoke Tester', email, password: 'password123', role: 'farmer',
      language: 'bn', consent: { dataProcessing: true },
    });
    expect(reg.status).toBe(201);
    const oldToken = reg.body.data.token as string;
    const meBefore = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${oldToken}`);
    expect(meBefore.status).toBe(200);

    const changed = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${oldToken}`)
      .send({ currentPassword: 'password123', newPassword: 'newpassword456' });
    expect(changed.status).toBe(200);
    const newToken = changed.body.data.token as string;
    expect(newToken).toBeTruthy();
    expect(newToken).not.toBe(oldToken);

    const meOld = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${oldToken}`);
    expect(meOld.status).toBe(401);
    expect(meOld.body.error.code).toBe('TOKEN_REVOKED');

    const meNew = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${newToken}`);
    expect(meNew.status).toBe(200);

    // Legacy token without tv (=0) is also revoked after the change.
    const user = await User.findOne({ email });
    const legacy = jwt.sign(
      { userId: String(user!._id), role: 'farmer', email },
      env.JWT_SECRET,
    );
    const meLegacy = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${legacy}`);
    expect(meLegacy.status).toBe(401);
  });
});
