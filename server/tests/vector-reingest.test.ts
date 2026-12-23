import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { env } from '../src/config/env.js';
import {
  getReingestStatus,
  resetReingestState,
  startReingest,
  waitForReingest,
} from '../src/services/vectorReingest.js';

/**
 * Admin vector re-ingest: after the text-embedding-004 retirement
 * (2026-12-23) stored vectors no longer match new query embeddings.
 * The endpoint must be admin-only, single-flight, and honest about
 * configuration — credentials never leave the server.
 */
const adminUser = {
  id: '65f1a2b3c4d5e6f7a8b9c0a1',
  role: 'admin',
  email: 'admin@agromind.local',
  name: 'Admin',
  toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0a1', role: 'admin' }),
};
const farmerUser = {
  id: '65f1a2b3c4d5e6f7a8b9c0d1',
  role: 'farmer',
  email: 'farmer@agromind.local',
  name: 'Farmer',
  toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0d1', role: 'farmer' }),
};
const adminToken = jwt.sign(
  { userId: adminUser.id, role: adminUser.role, email: adminUser.email },
  env.JWT_SECRET,
);
const farmerToken = jwt.sign(
  { userId: farmerUser.id, role: farmerUser.role, email: farmerUser.email },
  env.JWT_SECRET,
);

describe('admin vector re-ingest endpoint', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetReingestState();
  });

  it('rejects unauthenticated calls with 401', async () => {
    const status = await request(app).get('/api/admin/vector-store/status');
    expect(status.status).toBe(401);
    const start = await request(app).post('/api/admin/vector-store/reingest');
    expect(start.status).toBe(401);
  });

  it('rejects non-admin users with 403', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
    const status = await request(app)
      .get('/api/admin/vector-store/status')
      .set('Authorization', `Bearer ${farmerToken}`);
    expect(status.status).toBe(403);
    const start = await request(app)
      .post('/api/admin/vector-store/reingest')
      .set('Authorization', `Bearer ${farmerToken}`);
    expect(start.status).toBe(403);
  });

  it('admin can read status with embedded/skipped/total', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(adminUser as any);
    const res = await request(app)
      .get('/api/admin/vector-store/status')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      state: 'idle',
      total: 0,
      embedded: 0,
      skipped: 0,
    });
    expect(typeof res.body.data.configured).toBe('boolean');
  });

  it('admin start is honest when unconfigured (503) or accepted (202)', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(adminUser as any);
    const res = await request(app)
      .post('/api/admin/vector-store/reingest')
      .set('Authorization', `Bearer ${adminToken}`);
    // Test env has no DATABASE_URL/embedding key, so 503 is expected;
    // accept 202 if a developer env happens to configure both.
    expect([202, 503]).toContain(res.status);
    if (res.status === 503) {
      expect(res.body.error.code).toBe('VECTOR_STORE_UNCONFIGURED');
    }
    await waitForReingest();
  });
});

describe('vector re-ingest service', () => {
  beforeEach(() => {
    resetReingestState();
  });

  it('is single-flight and reports progress and result', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const deps = {
      configured: () => true,
      init: async () => undefined,
      ingest: async (
        onProgress: (p: { total: number; embedded: number; skipped: number }) => void,
      ) => {
        onProgress({ total: 3, embedded: 1, skipped: 0 });
        await gate;
        return {
          total: 3,
          embedded: 2,
          skipped: 1,
          duplicatesSkipped: 0,
          semanticSubChunks: 0,
        };
      },
    };
    expect(startReingest(deps)).toBe('started');
    expect(startReingest(deps)).toBe('running');
    await new Promise((resolve) => setImmediate(resolve));
    expect(getReingestStatus(deps)).toMatchObject({
      state: 'running',
      total: 3,
      embedded: 1,
    });
    release();
    await waitForReingest();
    expect(getReingestStatus(deps)).toMatchObject({
      state: 'done',
      total: 3,
      embedded: 2,
      skipped: 1,
      error: null,
    });
  });

  it('reports unconfigured without starting', () => {
    expect(startReingest({ configured: () => false })).toBe('unconfigured');
    expect(getReingestStatus({ configured: () => false }).state).toBe('idle');
  });

  it('records failure honestly and allows a retry', async () => {
    const failing = {
      configured: () => true,
      init: async () => undefined,
      ingest: async () => {
        throw new Error('embedding quota exhausted');
      },
    };
    expect(startReingest(failing)).toBe('started');
    await waitForReingest();
    expect(getReingestStatus(failing)).toMatchObject({
      state: 'failed',
      error: 'embedding quota exhausted',
    });
    expect(startReingest(failing)).toBe('started');
    await waitForReingest();
  });
});
