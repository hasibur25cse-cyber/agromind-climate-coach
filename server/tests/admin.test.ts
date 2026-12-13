import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { KnowledgeSource } from '../src/models/KnowledgeSource.js';
import { KnowledgeChunk } from '../src/models/KnowledgeChunk.js';
import { Farm } from '../src/models/Farm.js';
import { RiskSnapshot } from '../src/models/RiskSnapshot.js';
import { AdviceRecord } from '../src/models/AdviceRecord.js';
import { AdviceFeedback } from '../src/models/AdviceFeedback.js';
import { BacktestRun } from '../src/models/BacktestRun.js';
import { WeatherCache } from '../src/models/WeatherCache.js';
import { SupportReport } from '../src/models/SupportReport.js';
import { env } from '../src/config/env.js';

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

function leanChain(result: unknown) {
  return {
    sort: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    populate: vi.fn().mockReturnThis(),
    lean: vi.fn().mockResolvedValue(result),
  };
}

describe('Admin Endpoints (/api/admin)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(AuditLog, 'create').mockResolvedValue({} as any);
  });

  it('rejects non-admin users with 403', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);

    const res = await request(app)
      .get('/api/admin/stats')
      .set('Authorization', `Bearer ${farmerToken}`);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  describe('GET /api/admin/stats', () => {
    it('returns role, farm, risk, advice, feedback, and knowledge aggregates', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(adminUser as any);
      vi.spyOn(User, 'aggregate').mockResolvedValue([
        { _id: 'farmer', count: 10 },
        { _id: 'officer', count: 2 },
        { _id: 'admin', count: 1 },
      ] as any);
      vi.spyOn(User, 'countDocuments').mockImplementation((async (filter: any) =>
        // Pending count uses { officerApproved: { $ne: true } } so legacy
        // officers without the field are counted too (issue 27).
        filter?.officerApproved?.$ne === true ? 1 : 3) as any);

      vi.spyOn(Farm, 'countDocuments').mockResolvedValue(4);
      vi.spyOn(Farm, 'distinct').mockResolvedValue(['Bogra', 'Rangpur', 'Khulna'] as any);

      vi.spyOn(AdviceRecord, 'countDocuments').mockImplementation((async (filter: any) => {
        if (filter?.escalatedToOfficer) return 2;
        if (filter?.createdAt) return 5;
        return 7;
      }) as any);

      vi.spyOn(AdviceFeedback, 'countDocuments').mockImplementation((async (filter: any) => {
        if (filter?.followed === 'yes') return 3;
        if (filter?.followed === 'partly') return 2;
        if (filter?.followed === 'no') return 1;
        return 6;
      }) as any);

      vi.spyOn(KnowledgeSource, 'countDocuments').mockImplementation((async (filter: any) =>
        filter?.status === 'verified' ? 8 : 10) as any);
      vi.spyOn(KnowledgeChunk, 'countDocuments').mockImplementation((async (filter: any) =>
        filter?.status === 'verified' ? 25 : 30) as any);

      vi.spyOn(RiskSnapshot, 'aggregate').mockResolvedValue([
        { _id: { farm: 'farm-a', riskType: 'heat' }, level: 'high' },
        { _id: { farm: 'farm-a', riskType: 'drought' }, level: 'moderate' },
        { _id: { farm: 'farm-b', riskType: 'heat' }, level: 'low' },
        { _id: { farm: 'farm-c', riskType: 'cold_wave' }, level: 'high' },
        { _id: { farm: 'farm-d', riskType: 'heat' }, level: 'extreme' },
      ] as any);

      vi.spyOn(BacktestRun, 'countDocuments').mockResolvedValue(3);
      vi.spyOn(SupportReport, 'countDocuments').mockImplementation((async (filter: any) => {
        if (filter?.status === 'open') return 2;
        if (filter?.status === 'in_progress') return 1;
        return 3;
      }) as any);
      vi.spyOn(WeatherCache, 'countDocuments').mockImplementation((async (filter: any) =>
        filter?.fetchedAt ? 1 : 5) as any);
      vi.spyOn(WeatherCache, 'findOne').mockReturnValue(leanChain({
        fetchedAt: new Date('2026-01-01T00:00:00.000Z'),
      }) as any);

      const res = await request(app)
        .get('/api/admin/stats')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.users).toMatchObject({
        total: 13,
        farmers: 10,
        officers: 2,
        admins: 1,
        pendingOfficers: 1,
        newLast7Days: 3,
      });
      expect(res.body.data.farms).toEqual({
        total: 4,
        districtsCovered: 3,
        withRiskData: 4,
        withoutRiskData: 0,
      });
      expect(res.body.data.risks.latestByLevel).toEqual({
        high: 2,
        moderate: 1,
        low: 1,
        unknown: 1,
      });
      expect(res.body.data.risks.farmsWithActiveAlerts).toBe(2);
      expect(res.body.data.feedback).toMatchObject({
        total: 6,
        positiveRatePercent: 83,
      });
      expect(res.body.data.knowledge).toMatchObject({
        sources: 10,
        verifiedSources: 8,
        chunks: 30,
        verifiedChunks: 25,
        chunkVerificationPercent: 83,
      });
      expect(res.body.data.support).toEqual({ open: 2, inProgress: 1, total: 3 });
    });
  });

  describe('GET /api/admin/audit-log', () => {
    it('filters logs and enriches actor names and roles', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(adminUser as any);
      const findSpy = vi.spyOn(AuditLog, 'find').mockReturnValue(leanChain([
        {
          _id: 'log-1',
          actor: adminUser.id,
          action: 'officer_approve',
          entity: 'user',
          entityId: 'target-1',
          at: new Date('2026-01-02T00:00:00.000Z'),
        },
        {
          _id: 'log-2',
          actor: 'system',
          action: 'risk_recompute',
          entity: 'farm',
          entityId: 'farm-1',
          at: new Date('2026-01-01T00:00:00.000Z'),
        },
      ]) as any);
      vi.spyOn(AuditLog, 'countDocuments').mockResolvedValue(2);
      vi.spyOn(User, 'find').mockReturnValue(leanChain([
        { _id: adminUser.id, name: 'Admin', role: 'admin' },
      ]) as any);

      const res = await request(app)
        .get('/api/admin/audit-log?action=officer_approve&limit=10')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(findSpy).toHaveBeenCalledWith({ action: 'officer_approve' });
      expect(res.body.data[0]).toMatchObject({
        id: 'log-1',
        actorName: 'Admin',
        actorRole: 'admin',
      });
      expect(res.body.data[1]).toMatchObject({
        id: 'log-2',
        actorName: 'System',
        actorRole: null,
      });
      expect(res.body.pagination).toMatchObject({ total: 2, page: 1, limit: 10, hasMore: false });
    });
  });

  describe('GET /api/admin/system-health', () => {
    it('reports database, knowledge, and weather cache status', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(adminUser as any);
      vi.spyOn(KnowledgeSource, 'countDocuments').mockImplementation((async (filter: any) =>
        filter?.status === 'verified' ? 8 : 10) as any);
      vi.spyOn(KnowledgeChunk, 'countDocuments').mockImplementation((async (filter: any) =>
        filter?.status === 'verified' ? 25 : 30) as any);
      vi.spyOn(WeatherCache, 'countDocuments').mockImplementation((async (filter: any) =>
        filter?.fetchedAt ? 2 : 5) as any);
      vi.spyOn(WeatherCache, 'findOne').mockReturnValue(leanChain({
        fetchedAt: new Date('2026-01-01T00:00:00.000Z'),
      }) as any);

      const res = await request(app)
        .get('/api/admin/system-health')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        status: 'degraded',
        database: { ready: false },
        knowledge: { sources: 10, verifiedSources: 8, chunks: 30, verifiedChunks: 25 },
        weatherCache: { entries: 5, staleEntries: 2 },
      });
      expect(typeof res.body.data.uptimeSeconds).toBe('number');
    });
  });

  describe('PATCH /api/admin/users/:id/approve-officer', () => {
    it('approves a pending officer and writes an audit entry', async () => {
      const officer = {
        id: '65f1a2b3c4d5e6f7a8b9c0e1',
        role: 'officer',
        email: 'officer@agromind.local',
        district: 'Bogra',
        officerApproved: false,
        save: vi.fn().mockResolvedValue(true),
        toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0e1', officerApproved: true }),
      };
      vi.spyOn(User, 'findById')
        .mockResolvedValueOnce(adminUser as any)
        .mockResolvedValueOnce(officer as any);
      // Approval is a targeted $set (issue 27), not a full-document save().
      const updateSpy = vi
        .spyOn(User, 'findByIdAndUpdate')
        .mockResolvedValueOnce({ ...officer, officerApproved: true } as any);
      const auditSpy = vi.spyOn(AuditLog, 'create');

      const res = await request(app)
        .patch('/api/admin/users/65f1a2b3c4d5e6f7a8b9c0e1/approve-officer')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.message).toBe('Officer approved successfully');
      expect(updateSpy).toHaveBeenCalledWith(
        officer.id,
        { $set: { officerApproved: true } },
        { new: true },
      );
      expect(officer.save).not.toHaveBeenCalled();
      expect(auditSpy).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'officer_approve', entity: 'user' }),
      );
    });

    it('is idempotent and does not write a second audit entry', async () => {
      const officer = {
        id: '65f1a2b3c4d5e6f7a8b9c0e1',
        role: 'officer',
        email: 'officer@agromind.local',
        district: 'Bogra',
        officerApproved: true,
        save: vi.fn(),
        toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0e1', officerApproved: true }),
      };
      vi.spyOn(User, 'findById')
        .mockResolvedValueOnce(adminUser as any)
        .mockResolvedValueOnce(officer as any);
      const auditSpy = vi.spyOn(AuditLog, 'create');

      const res = await request(app)
        .patch('/api/admin/users/65f1a2b3c4d5e6f7a8b9c0e1/approve-officer')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.message).toBe('Officer is already approved');
      expect(officer.save).not.toHaveBeenCalled();
      expect(auditSpy).not.toHaveBeenCalled();
    });

    it('rejects approval for non-officer accounts', async () => {
      vi.spyOn(User, 'findById')
        .mockResolvedValueOnce(adminUser as any)
        .mockResolvedValueOnce(farmerUser as any);

      const res = await request(app)
        .patch('/api/admin/users/65f1a2b3c4d5e6f7a8b9c0d1/approve-officer')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_ROLE');
    });
  });

  describe('POST /api/admin/knowledge', () => {
    it('rejects duplicate source URLs with 409 DUPLICATE_SOURCE', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(adminUser as any);
      vi.spyOn(KnowledgeSource, 'findOne').mockResolvedValue({ id: 'existing' } as any);
      const createSpy = vi.spyOn(KnowledgeSource, 'create');

      const res = await request(app)
        .post('/api/admin/knowledge')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          kind: 'source',
          title: 'Duplicate Source',
          publisher: 'DAE',
          url: 'https://example.com/duplicate-source',
          status: 'verified',
        });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('DUPLICATE_SOURCE');
      expect(createSpy).not.toHaveBeenCalled();
    });
  });
});
