import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { SavedItem } from '../src/models/SavedItem.js';
import { MarketWatch } from '../src/models/MarketWatch.js';
import { AssistantFeedback } from '../src/models/AssistantFeedback.js';
import { ClientErrorReport } from '../src/models/ClientErrorReport.js';
import { CommunityPostReport } from '../src/models/CommunityPostReport.js';
import { CommunityPost } from '../src/models/CommunityPost.js';
import { Notification } from '../src/models/Notification.js';
import { csvCell } from '../src/services/csv.js';
import { env } from '../src/config/env.js';

/**
 * Final-sweep regressions (2026-12-21): CSV formula guard with leading
 * whitespace, password-reset phone validation, unauthenticated access to
 * every overnight endpoint, and data-export/account-deletion covering the
 * overnight collections (saved/watchlist/feedback/client-errors/reports/
 * notifications).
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
  if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
});

async function createUser(password = 'Password123!') {
  const user = await User.create({
    name: 'Sweep Farmer',
    email: `sweep-${Math.random().toString(36).slice(2, 8)}@example.com`,
    passwordHash: await bcrypt.hash(password, 4),
    role: 'farmer',
    language: 'bn',
    district: 'Bogura',
    consent: { dataProcessing: true },
  });
  const token = jwt.sign({ userId: user.id, role: user.role, email: user.email }, env.JWT_SECRET);
  return { user, token, id: user.id, auth: { Authorization: `Bearer ${token}` } };
}

describe('final sweep: CSV formula injection', () => {
  it('neutralises formula cells even with leading whitespace', () => {
    expect(csvCell('  =SUM(A1:A9)')).toBe("'  =SUM(A1:A9)");
    expect(csvCell('\t@evil')).toBe("'\t@evil");
    expect(csvCell('|calc')).toBe("'|calc");
    expect(csvCell('ধান')).toBe('ধান');
  });
});

describe('final sweep: password-reset-request phone validation', () => {
  it('rejects a non-phone contact string with 400, accepts a real number', async () => {
    const bad = await request(app)
      .post('/api/auth/password-reset-request')
      .send({ email: 'someone@example.com', phone: '<script>alert(1)</script>' });
    expect(bad.status).toBe(400);

    const good = await request(app)
      .post('/api/auth/password-reset-request')
      .send({ email: 'someone@example.com', phone: '+880 1712-345678' });
    expect(good.status).toBe(202);
  });
});

describe('final sweep: overnight endpoints require auth', () => {
  it('returns 401 unauthenticated for every new endpoint', async () => {
    const checks: Array<[string, string]> = [
      ['get', '/api/notifications'],
      ['post', '/api/notifications/read-all'],
      ['post', '/api/notifications'],
      ['patch', '/api/me'],
      ['get', '/api/support/reports/mine'],
      ['get', '/api/farms/messages/unread-count'],
      ['post', '/api/community/posts/64b64c2f4f1a2b3c4d5e6f70/report'],
      ['get', '/api/saved'],
      ['post', '/api/saved'],
      ['get', '/api/market/watchlist'],
      ['post', '/api/market/watchlist'],
      ['get', '/api/admin/export/users.csv'],
      ['get', '/api/admin/export/farms.csv'],
      ['post', '/api/admin/market/notify-watchers'],
      ['get', '/api/admin/client-errors'],
      ['get', '/api/admin/officer-response-stats'],
      ['post', '/api/advisor/feedback'],
      ['post', '/api/client-errors'],
    ];
    for (const [method, path] of checks) {
      const res = await (request(app) as never as Record<string, (p: string) => Promise<{ status: number }>>)[
        method
      ](path);
      expect(res.status, `${method.toUpperCase()} ${path}`).toBe(401);
    }
  });
});

describe('final sweep: export + deletion cover overnight collections', () => {
  it('exports and then deletes saved/watch/feedback/client-error/report/notification rows', async () => {
    const { user, auth } = await createUser();
    const other = await createUser();
    const post = await CommunityPost.create({
      author: other.id,
      authorRole: 'farmer',
      text: 'পোস্ট',
      section: 'general',
      scope: 'all',
    });
    await SavedItem.create({ user: user.id, kind: 'post', refId: post.id, title: 't', body: 'b' });
    await MarketWatch.create({ user: user.id, cropKey: 'paddy' });
    await AssistantFeedback.create({ user: user.id, rating: 'up', question: 'q', answerExcerpt: 'a' });
    await ClientErrorReport.create({ user: user.id, kind: 'error', message: 'boom', url: '/app' });
    await CommunityPostReport.create({ post: post.id, reporter: user.id, reason: 'ভুল' });
    await Notification.create({
      audience: 'user',
      userId: user.id,
      type: 'announcement',
      title: 't',
      body: 'b',
    });
    const broadcast = await Notification.create({
      audience: 'all',
      type: 'announcement',
      title: 'all',
      body: 'b',
      readBy: [user.id],
    });

    const exported = await request(app).get('/api/me/data-export').set(auth);
    expect(exported.status).toBe(200);
    expect(exported.body.savedItems).toHaveLength(1);
    expect(exported.body.marketWatches).toHaveLength(1);
    expect(exported.body.assistantFeedback).toHaveLength(1);
    expect(exported.body.clientErrorReports).toHaveLength(1);
    expect(exported.body.communityPostReports).toHaveLength(1);
    expect(exported.body.notifications).toHaveLength(1);
    expect(JSON.stringify(exported.body)).not.toContain('passwordHash');

    const deleted = await request(app)
      .delete('/api/me')
      .set(auth)
      .send({ password: 'Password123!' });
    expect(deleted.status).toBe(200);
    expect(deleted.body.deletedCounts.savedItems).toBe(1);
    expect(deleted.body.deletedCounts.marketWatches).toBe(1);
    expect(deleted.body.deletedCounts.notifications).toBe(1);

    expect(await SavedItem.countDocuments({ user: user.id })).toBe(0);
    expect(await MarketWatch.countDocuments({ user: user.id })).toBe(0);
    expect(await AssistantFeedback.countDocuments({ user: user.id })).toBe(0);
    expect(await ClientErrorReport.countDocuments({ user: user.id })).toBe(0);
    expect(await CommunityPostReport.countDocuments({ reporter: user.id })).toBe(0);
    expect(await Notification.countDocuments({ audience: 'user', userId: user.id })).toBe(0);
    const remaining = await Notification.findById(broadcast.id);
    expect(remaining?.readBy.map(String)).not.toContain(user.id);
  });
});
