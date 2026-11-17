import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { roleGuard } from '../src/middleware/roleGuard.js';
import { AppError } from '../src/middleware/AppError.js';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import { KnowledgeSource } from '../src/models/KnowledgeSource.js';
import { KnowledgeChunk } from '../src/models/KnowledgeChunk.js';

describe('Role Guard Middleware Unit Tests', () => {
  it('throws 401 UNAUTHORIZED if req.user is missing', () => {
    const middleware = roleGuard('admin');
    const req: any = {};
    const res: any = {};
    const next = vi.fn();

    middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(AppError);
    expect(err.statusCode).toBe(401);
    expect(err.code).toBe('UNAUTHORIZED');
  });

  it('throws 403 FORBIDDEN if user role does not match allowed roles', () => {
    const middleware = roleGuard('admin');
    const req: any = { user: { role: 'farmer' } };
    const res: any = {};
    const next = vi.fn();

    middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(AppError);
    expect(err.statusCode).toBe(403);
    expect(err.code).toBe('FORBIDDEN');
  });

  it('calls next() without error if user role is in allowed roles', () => {
    const middleware = roleGuard('officer', 'admin');
    const req: any = { user: { role: 'officer', officerApproved: true } };
    const res: any = {};
    const next = vi.fn();

    middleware(req, res, next);

    expect(next).toHaveBeenCalledWith();
  });

  it('blocks an officer who is not approved by an admin', () => {
    const middleware = roleGuard('officer', 'admin');
    const req: any = { user: { role: 'officer', officerApproved: false } };
    const res: any = {};
    const next = vi.fn();

    middleware(req, res, next);

    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(AppError);
    expect(err.statusCode).toBe(403);
    expect(err.code).toBe('OFFICER_NOT_APPROVED');
  });
});

describe('Role Guard Endpoint Authorization Integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const farmerUser = {
    id: '65f1a2b3c4d5e6f7a8b9c0d1',
    role: 'farmer',
    email: 'farmer@agromind.local',
    toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0d1', role: 'farmer', email: 'farmer@agromind.local' }),
  };

  const officerUser = {
    id: '65f1a2b3c4d5e6f7a8b9c0d2',
    role: 'officer',
    email: 'officer@agromind.local',
    district: 'Dhaka',
    officerApproved: true,
    toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0d2', role: 'officer', email: 'officer@agromind.local' }),
  };

  const pendingOfficerUser = {
    ...officerUser,
    id: '65f1a2b3c4d5e6f7a8b9c0d4',
    email: 'pending@agromind.local',
    officerApproved: false,
  };

  const adminUser = {
    id: '65f1a2b3c4d5e6f7a8b9c0d3',
    role: 'admin',
    email: 'admin@agromind.local',
    toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0d3', role: 'admin', email: 'admin@agromind.local' }),
  };

  it('rejects unauthenticated requests to protected officer route with 401', async () => {
    const res = await request(app).get('/api/officer/farmers');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects farmer accessing officer route with 403', async () => {
    vi.spyOn(User, 'findById').mockResolvedValueOnce(farmerUser as any);
    const farmerToken = jwt.sign(
      { userId: farmerUser.id, role: farmerUser.role, email: farmerUser.email },
      env.JWT_SECRET,
    );

    const res = await request(app)
      .get('/api/officer/farmers')
      .set('Authorization', `Bearer ${farmerToken}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('blocks an unapproved officer from officer routes', async () => {
    vi.spyOn(User, 'findById').mockResolvedValueOnce(pendingOfficerUser as any);
    const token = jwt.sign(
      { userId: pendingOfficerUser.id, role: 'officer', email: pendingOfficerUser.email },
      env.JWT_SECRET,
    );

    const res = await request(app)
      .get('/api/officer/farmers')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('OFFICER_NOT_APPROVED');
  });

  it('allows an approved officer accessing officer routes', async () => {
    vi.spyOn(User, 'findById').mockResolvedValueOnce(officerUser as any);
    vi.spyOn(Farm, 'aggregate').mockResolvedValueOnce([] as any).mockResolvedValueOnce([] as any);
    vi.spyOn(User, 'find').mockReturnValue({
      select: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue([]) }),
    } as any);
    const officerToken = jwt.sign(
      { userId: officerUser.id, role: officerUser.role, email: officerUser.email },
      env.JWT_SECRET,
    );

    const res = await request(app)
      .get('/api/officer/farmers')
      .set('Authorization', `Bearer ${officerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual([]);
  });

  it('rejects non-admin accessing admin knowledge endpoints with 403', async () => {
    vi.spyOn(User, 'findById').mockResolvedValueOnce(farmerUser as any);
    const farmerToken = jwt.sign(
      { userId: farmerUser.id, role: farmerUser.role, email: farmerUser.email },
      env.JWT_SECRET,
    );

    const res = await request(app)
      .get('/api/admin/knowledge')
      .set('Authorization', `Bearer ${farmerToken}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('allows admin accessing admin knowledge endpoints', async () => {
    vi.spyOn(User, 'findById').mockResolvedValueOnce(adminUser as any);
    const query = {
      sort: vi.fn().mockReturnThis(),
      populate: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue([]),
    };
    vi.spyOn(KnowledgeSource, 'find').mockReturnValue(query as any);
    vi.spyOn(KnowledgeChunk, 'find').mockReturnValue(query as any);
    vi.spyOn(KnowledgeSource, 'countDocuments').mockResolvedValue(0);
    vi.spyOn(KnowledgeChunk, 'countDocuments').mockResolvedValue(0);

    const adminToken = jwt.sign(
      { userId: adminUser.id, role: adminUser.role, email: adminUser.email },
      env.JWT_SECRET,
    );

    const res = await request(app)
      .get('/api/admin/knowledge')
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual({ sources: [], chunks: [] });
  });
});