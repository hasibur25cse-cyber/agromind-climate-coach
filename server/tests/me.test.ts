import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import { RiskSnapshot } from '../src/models/RiskSnapshot.js';
import { AdviceRecord } from '../src/models/AdviceRecord.js';
import { AdviceFeedback } from '../src/models/AdviceFeedback.js';
import { BacktestRun } from '../src/models/BacktestRun.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { env } from '../src/config/env.js';

describe('Farmer Data Sovereignty Endpoints (/api/me) - Rule 6', () => {
  const farmerUser = {
    id: '65f1a2b3c4d5e6f7a8b9c0d1',
    role: 'farmer',
    email: 'farmer@agromind.local',
    name: 'Farmer Rahim',
    toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0d1', name: 'Farmer Rahim', email: 'farmer@agromind.local' }),
  };

  const farmerToken = jwt.sign(
    { userId: farmerUser.id, role: farmerUser.role, email: farmerUser.email },
    env.JWT_SECRET,
  );

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(AuditLog, 'create').mockResolvedValue({} as any);
  });

  describe('GET /api/me/data-export', () => {
    it('rejects unauthenticated request with 401', async () => {
      const res = await request(app).get('/api/me/data-export');
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('exports complete user data archive adhering to Rule 6', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
      const mockFarm = {
        _id: '65f1a2b3c4d5e6f7a8b9c0f1',
        id: '65f1a2b3c4d5e6f7a8b9c0f1',
        name: 'My Bogra Farm',
        toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0f1', name: 'My Bogra Farm' }),
      };
      vi.spyOn(Farm, 'find').mockResolvedValueOnce([mockFarm as any]);

      const mockFeedback = {
        id: '65f1a2b3c4d5e6f7a8b9c0b1',
        followed: 'yes',
        toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0b1', followed: 'yes' }),
      };
      vi.spyOn(AdviceFeedback, 'find').mockResolvedValueOnce([mockFeedback as any]);

      const mockRisk = {
        id: '65f1a2b3c4d5e6f7a8b9c0r1',
        riskType: 'heat',
        level: 'high',
        toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0r1', riskType: 'heat', level: 'high' }),
      };
      vi.spyOn(RiskSnapshot, 'find').mockResolvedValueOnce([mockRisk as any]);

      const mockAdvice = {
        id: '65f1a2b3c4d5e6f7a8b9c0a1',
        whyThisAdvice: 'Heat stress warning',
        toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0a1', whyThisAdvice: 'Heat stress warning' }),
      };
      vi.spyOn(AdviceRecord, 'find').mockResolvedValueOnce([mockAdvice as any]);

      const mockBacktest = {
        id: '65f1a2b3c4d5e6f7a8b9c0t1',
        ruleVersion: '1.0.0',
        toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0t1', ruleVersion: '1.0.0' }),
      };
      vi.spyOn(BacktestRun, 'find').mockResolvedValueOnce([mockBacktest as any]);

      const res = await request(app)
        .get('/api/me/data-export')
        .set('Authorization', `Bearer ${farmerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body).toHaveProperty('exportTimestamp');
      expect(res.body.user.email).toBe(farmerUser.email);
      expect(res.body.farms.length).toBe(1);
      expect(res.body.feedback.length).toBe(1);
      expect(res.body.riskSnapshots.length).toBe(1);
      expect(res.body.adviceRecords.length).toBe(1);
      expect(res.body.backtests.length).toBe(1);
    });
  });

  describe('DELETE /api/me', () => {
    it('irrevocably cascades deletion across user and all related records', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
      const mockFarm = {
        _id: '65f1a2b3c4d5e6f7a8b9c0f1',
      };
      vi.spyOn(Farm, 'find').mockResolvedValueOnce([mockFarm as any]);

      const deleteFeedbackSpy = vi.spyOn(AdviceFeedback, 'deleteMany').mockResolvedValueOnce({ deletedCount: 2 } as any);
      const deleteAdviceSpy = vi.spyOn(AdviceRecord, 'deleteMany').mockResolvedValueOnce({ deletedCount: 3 } as any);
      const deleteRiskSpy = vi.spyOn(RiskSnapshot, 'deleteMany').mockResolvedValueOnce({ deletedCount: 5 } as any);
      const deleteBacktestSpy = vi.spyOn(BacktestRun, 'deleteMany').mockResolvedValueOnce({ deletedCount: 1 } as any);
      const deleteFarmSpy = vi.spyOn(Farm, 'deleteMany').mockResolvedValueOnce({ deletedCount: 1 } as any);
      const deleteUserSpy = vi.spyOn(User, 'findByIdAndDelete').mockResolvedValueOnce(farmerUser as any);

      const res = await request(app)
        .delete('/api/me')
        .set('Authorization', `Bearer ${farmerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(deleteFeedbackSpy).toHaveBeenCalledWith({ farmer: farmerUser.id });
      expect(deleteAdviceSpy).toHaveBeenCalledWith({ farm: { $in: [mockFarm._id] } });
      expect(deleteRiskSpy).toHaveBeenCalledWith({ farm: { $in: [mockFarm._id] } });
      expect(deleteBacktestSpy).toHaveBeenCalledWith({ farm: { $in: [mockFarm._id] } });
      expect(deleteFarmSpy).toHaveBeenCalledWith({ owner: farmerUser.id });
      expect(deleteUserSpy).toHaveBeenCalledWith(farmerUser.id);
      expect(res.body.deletedCounts).toEqual({
        user: 1,
        farms: 1,
        risks: 5,
        advice: 3,
        feedback: 2,
        backtests: 1,
      });
      expect(res.headers['set-cookie'][0]).toContain('token=;');
    });
  });
});