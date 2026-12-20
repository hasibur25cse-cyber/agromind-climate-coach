import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { AssistantFeedback } from '../src/models/AssistantFeedback.js';
import { ClientErrorReport } from '../src/models/ClientErrorReport.js';
import { OfficerMessage } from '../src/models/OfficerMessage.js';
import { Farm } from '../src/models/Farm.js';
import { computeOfficerResponseStats } from '../src/services/officerResponseStats.js';
import { env } from '../src/config/env.js';

const farmer = { id: '65f1a2b3c4d5e6f7a8b9c0d1', role: 'farmer', email: 'f@x.local', name: 'Farmer' };
const admin = { id: '65f1a2b3c4d5e6f7a8b9c0a1', role: 'admin', email: 'a@x.local', name: 'Admin' };
const tokenFor = (user: typeof farmer) =>
  jwt.sign({ userId: user.id, role: user.role, email: user.email }, env.JWT_SECRET);

describe('officer response stats (pure)', () => {
  it('averages first response per officer/district, honest null when unanswered', () => {
    const t0 = new Date('2026-12-20T10:00:00Z');
    const stats = computeOfficerResponseStats([
      { farmId: 'f1', district: 'Dhaka', senderRole: 'farmer', officerId: null, createdAt: t0 },
      { farmId: 'f1', district: 'Dhaka', senderRole: 'officer', officerId: 'o1', createdAt: new Date(t0.getTime() + 2 * 3600_000) },
      { farmId: 'f2', district: 'Dhaka', senderRole: 'farmer', officerId: null, createdAt: t0 },
      { farmId: 'f3', district: 'Khulna', senderRole: 'farmer', officerId: null, createdAt: t0 },
      { farmId: 'f3', district: 'Khulna', senderRole: 'officer', officerId: 'o1', createdAt: new Date(t0.getTime() + 4 * 3600_000) },
    ]);
    expect(stats.overall).toEqual({ threads: 3, answered: 2, unanswered: 1, avgFirstResponseMs: 3 * 3600_000 });
    expect(stats.byOfficer).toEqual([
      { officerId: 'o1', threads: 2, answered: 2, unanswered: 0, avgFirstResponseMs: 3 * 3600_000 },
    ]);
    const dhaka = stats.byDistrict.find((entry) => entry.district === 'Dhaka');
    expect(dhaka).toMatchObject({ threads: 2, answered: 1, unanswered: 1, avgFirstResponseMs: 2 * 3600_000 });
  });

  it('returns null average (no fabricated number) when nothing answered', () => {
    const stats = computeOfficerResponseStats([
      { farmId: 'f1', district: 'Dhaka', senderRole: 'farmer', officerId: null, createdAt: new Date() },
    ]);
    expect(stats.overall.avgFirstResponseMs).toBeNull();
    expect(stats.byOfficer).toEqual([]);
  });
});

describe('assistant feedback + client errors', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('stores a 👍/👎 rating for a signed-in user', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(farmer as any);
    const create = vi
      .spyOn(AssistantFeedback, 'create')
      .mockResolvedValue({ id: 'fb1', rating: 'up' } as any);
    const res = await request(app)
      .post('/api/advisor/feedback')
      .set('Authorization', `Bearer ${tokenFor(farmer)}`)
      .send({ rating: 'up', question: 'সার?', answerExcerpt: 'উত্তর' });
    expect(res.status).toBe(201);
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ user: farmer.id, rating: 'up' }),
    );
  });

  it('rejects an invalid rating and unauthenticated reports', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(farmer as any);
    const bad = await request(app)
      .post('/api/advisor/feedback')
      .set('Authorization', `Bearer ${tokenFor(farmer)}`)
      .send({ rating: 'meh' });
    expect(bad.status).toBe(400);
    const anon = await request(app)
      .post('/api/client-errors')
      .send({ kind: 'error', message: 'boom', url: '/app' });
    expect(anon.status).toBe(401);
  });

  it('stores a size-capped client error with query string stripped', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(farmer as any);
    const create = vi.spyOn(ClientErrorReport, 'create').mockResolvedValue({ id: 'e1' } as any);
    const res = await request(app)
      .post('/api/client-errors')
      .set('Authorization', `Bearer ${tokenFor(farmer)}`)
      .send({ kind: 'error', message: 'boom', stack: 'at x', url: '/app?token=secret' });
    expect(res.status).toBe(201);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ url: '/app', message: 'boom' }));

    const tooBig = await request(app)
      .post('/api/client-errors')
      .set('Authorization', `Bearer ${tokenFor(farmer)}`)
      .send({ kind: 'error', message: 'x'.repeat(501), url: '/app' });
    expect(tooBig.status).toBe(400);
  });

  it('admin lists client errors; farmers are forbidden', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(farmer as any);
    const forbidden = await request(app)
      .get('/api/admin/client-errors')
      .set('Authorization', `Bearer ${tokenFor(farmer)}`);
    expect(forbidden.status).toBe(403);

    vi.spyOn(User, 'findById').mockResolvedValue(admin as any);
    vi.spyOn(ClientErrorReport, 'find').mockReturnValue({
      sort: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue([
        {
          _id: { toString: () => 'e1' },
          kind: 'error',
          message: 'boom',
          url: '/app',
          createdAt: new Date('2026-12-21T00:00:00Z'),
        },
      ]),
    } as any);
    const res = await request(app)
      .get('/api/admin/client-errors')
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(res.status).toBe(200);
    expect(res.body.data[0]).toMatchObject({ id: 'e1', message: 'boom' });
  });

  it('admin officer-response-stats joins farm district and officer name', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(admin as any);
    const t0 = new Date('2026-12-20T10:00:00Z');
    vi.spyOn(OfficerMessage, 'find').mockReturnValue({
      select: vi.fn().mockReturnThis(),
      sort: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue([
        { farm: { toString: () => 'f1' }, senderRole: 'farmer', officer: null, createdAt: t0 },
        {
          farm: { toString: () => 'f1' },
          senderRole: 'officer',
          officer: { toString: () => 'o1' },
          createdAt: new Date(t0.getTime() + 3600_000),
        },
      ]),
    } as any);
    vi.spyOn(Farm, 'find').mockReturnValue({
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue([{ _id: { toString: () => 'f1' }, district: 'Dhaka' }]),
    } as any);
    vi.spyOn(User, 'find').mockReturnValue({
      select: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue([{ _id: { toString: () => 'o1' }, name: 'Officer One', district: 'Dhaka' }]),
    } as any);
    const res = await request(app)
      .get('/api/admin/officer-response-stats')
      .set('Authorization', `Bearer ${tokenFor(admin)}`);
    expect(res.status).toBe(200);
    expect(res.body.data.overall.avgFirstResponseMs).toBe(3600_000);
    expect(res.body.data.byOfficer[0]).toMatchObject({ name: 'Officer One', district: 'Dhaka' });
    expect(res.body.data.byDistrict[0]).toMatchObject({ district: 'Dhaka', answered: 1 });
  });
});
