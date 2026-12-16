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
import { CropCareLog } from '../src/models/CropCareLog.js';
import { LedgerEntry } from '../src/models/LedgerEntry.js';
import { FarmerNote } from '../src/models/FarmerNote.js';
import { OfficerNote } from '../src/models/OfficerNote.js';
import { OfficerMessage } from '../src/models/OfficerMessage.js';
import { RotationPlan } from '../src/models/RotationPlan.js';
import { RotationEvaluation } from '../src/models/RotationEvaluation.js';
import { env } from '../src/config/env.js';

describe('Farm Management Endpoints (/api/farms)', () => {
  const farmerUser = {
    id: '65f1a2b3c4d5e6f7a8b9c0d1',
    role: 'farmer',
    email: 'farmer@agromind.local',
    district: 'Bogra',
    toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0d1', role: 'farmer', email: 'farmer@agromind.local' }),
  };

  const otherFarmerUser = {
    id: '65f1a2b3c4d5e6f7a8b9c0d9',
    role: 'farmer',
    email: 'other@agromind.local',
    toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0d9', role: 'farmer', email: 'other@agromind.local' }),
  };

  const unapprovedOfficerUser = {
    id: '65f1a2b3c4d5e6f7a8b9c0e1',
    role: 'officer',
    email: 'officer@agromind.local',
    district: 'Bogra',
    officerApproved: false,
    toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0e1', role: 'officer' }),
  };

  const approvedOfficerUser = {
    id: '65f1a2b3c4d5e6f7a8b9c0e2',
    role: 'officer',
    email: 'approved@agromind.local',
    district: 'Bogra',
    officerApproved: true,
    toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0e2', role: 'officer' }),
  };

  const unapprovedOfficerToken = jwt.sign(
    { userId: unapprovedOfficerUser.id, role: unapprovedOfficerUser.role, email: unapprovedOfficerUser.email },
    env.JWT_SECRET,
  );

  const approvedOfficerToken = jwt.sign(
    { userId: approvedOfficerUser.id, role: approvedOfficerUser.role, email: approvedOfficerUser.email },
    env.JWT_SECRET,
  );

  const farmerToken = jwt.sign(
    { userId: farmerUser.id, role: farmerUser.role, email: farmerUser.email },
    env.JWT_SECRET,
  );

  const otherFarmerToken = jwt.sign(
    { userId: otherFarmerUser.id, role: otherFarmerUser.role, email: otherFarmerUser.email },
    env.JWT_SECRET,
  );

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(AuditLog, 'create').mockResolvedValue({} as any);
  });

  describe('POST /api/farms', () => {
    it('rejects farm creation with coordinates outside Bangladesh bounds', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);

      const res = await request(app)
        .post('/api/farms')
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({
          name: 'Green Field',
          location: {
            type: 'Point',
            coordinates: [10.0, 10.0], // Out of bounds
          },
          district: 'Bogra',
          upazila: 'Sherpur',
          crop: { name: 'Aman Rice', stage: 'vegetative' },
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('creates farm successfully when valid coordinates and crop are provided', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
      const mockCreatedFarm = {
        id: '65f1a2b3c4d5e6f7a8b9c0f5',
        name: 'Bogra Paddy Field',
        owner: farmerUser.id,
        location: { type: 'Point', coordinates: [89.377, 24.8465] },
        district: 'Bogra',
        upazila: 'Sherpur',
        crop: { name: 'Boro Rice', stage: 'sowing' },
        toJSON: () => ({
          id: '65f1a2b3c4d5e6f7a8b9c0f5',
          name: 'Bogra Paddy Field',
          owner: farmerUser.id,
          location: { type: 'Point', coordinates: [89.377, 24.8465] },
          district: 'Bogra',
          upazila: 'Sherpur',
          crop: { name: 'Boro Rice', stage: 'sowing' },
        }),
      };
      vi.spyOn(Farm, 'create').mockResolvedValueOnce(mockCreatedFarm as any);

      const res = await request(app)
        .post('/api/farms')
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({
          name: 'Bogra Paddy Field',
          location: {
            type: 'Point',
            coordinates: [89.377, 24.8465],
          },
          district: 'Bogra',
          upazila: 'Sherpur',
          crop: {
            name: 'Boro Rice',
            stage: 'sowing',
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Bogra Paddy Field');
      expect(res.body.data.district).toBe('Bogra');
    });

    it('stores an optional structured soil test and echoes it back exactly as reported', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
      const soilTest = {
        ph: 6.4,
        organicMatterPercent: 1.8,
        nitrogenPpm: 42,
        phosphorusPpm: 9,
        potassiumPpm: 21,
        testedAt: '2026-10-01T00:00:00.000Z',
      };
      const createSpy = vi.spyOn(Farm, 'create').mockResolvedValueOnce({
        id: '65f1a2b3c4d5e6f7a8b9c0f6',
        toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0f6', soilTest }),
      } as any);

      const res = await request(app)
        .post('/api/farms')
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({
          name: 'Soil Test Field',
          location: { type: 'Point', coordinates: [89.377, 24.8465] },
          district: 'Bogra',
          upazila: 'Sherpur',
          crop: { name: 'Boro Rice' },
          soilTest: {
            ph: 6.4,
            organicMatterPercent: 1.8,
            nitrogenPpm: 42,
            phosphorusPpm: 9,
            potassiumPpm: 21,
            testedAt: '2026-10-01',
          },
        });

      expect(res.status).toBe(201);
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          soilTest: expect.objectContaining({ ph: 6.4, nitrogenPpm: 42 }),
        }),
      );
      expect(res.body.data.soilTest).toMatchObject({
        ph: 6.4,
        organicMatterPercent: 1.8,
        nitrogenPpm: 42,
        phosphorusPpm: 9,
        potassiumPpm: 21,
        testedAt: '2026-10-01T00:00:00.000Z',
      });
    });

    it('rejects a soil pH outside the measurable range', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
      const createSpy = vi.spyOn(Farm, 'create');

      const res = await request(app)
        .post('/api/farms')
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({
          name: 'Bad Soil Test',
          location: { type: 'Point', coordinates: [89.377, 24.8465] },
          district: 'Bogra',
          upazila: 'Sherpur',
          crop: { name: 'Boro Rice' },
          soilTest: { ph: 20 },
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(createSpy).not.toHaveBeenCalled();
    });

    it('rejects a negative soil nutrient value instead of silently dropping it', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
      const createSpy = vi.spyOn(Farm, 'create');

      const res = await request(app)
        .post('/api/farms')
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({
          name: 'Negative Nutrient Field',
          location: { type: 'Point', coordinates: [89.377, 24.8465] },
          district: 'Bogra',
          upazila: 'Sherpur',
          crop: { name: 'Boro Rice' },
          soilTest: { nitrogenPpm: -5 },
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(createSpy).not.toHaveBeenCalled();
    });
  });

  describe('GET /api/farms', () => {
    it('returns paginated farm list owned by the farmer', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
      const mockFarms = [
        {
          id: '65f1a2b3c4d5e6f7a8b9c0f5',
          name: 'Farm 1',
          owner: farmerUser.id,
          toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0f5', name: 'Farm 1' }),
        },
      ];

      vi.spyOn(Farm, 'find').mockReturnValueOnce({
        sort: vi.fn().mockReturnThis(),
        skip: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValueOnce(mockFarms),
      } as any);
      vi.spyOn(Farm, 'countDocuments').mockResolvedValueOnce(1);

      const res = await request(app)
        .get('/api/farms?page=1&limit=10')
        .set('Authorization', `Bearer ${farmerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBe(1);
      expect(res.body.pagination.total).toBe(1);
    });

    it('blocks an unapproved officer from listing farms', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(unapprovedOfficerUser as any);
      const findSpy = vi.spyOn(Farm, 'find');

      const res = await request(app)
        .get('/api/farms')
        .set('Authorization', `Bearer ${unapprovedOfficerToken}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('OFFICER_NOT_APPROVED');
      expect(findSpy).not.toHaveBeenCalled();
    });

    it('scopes an approved officer to their district and assignments', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(approvedOfficerUser as any);
      const findSpy = vi.spyOn(Farm, 'find').mockReturnValueOnce({
        sort: vi.fn().mockReturnThis(),
        skip: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValueOnce([]),
      } as any);
      vi.spyOn(Farm, 'countDocuments').mockResolvedValueOnce(0);

      const res = await request(app)
        .get('/api/farms')
        .set('Authorization', `Bearer ${approvedOfficerToken}`);

      expect(res.status).toBe(200);
      // Officer stored as legacy "Bogra": scope covers canonical Bogura,
      // Bangla and the legacy spelling so farms match either way (#24).
      expect(findSpy).toHaveBeenCalledWith({
        $or: [
          { assignedOfficer: approvedOfficerUser.id },
          { owner: approvedOfficerUser.id },
          { district: { $regex: '^\\s*Bogura\\s*$', $options: 'i' } },
          { district: { $regex: '^\\s*বগুড়া\\s*$', $options: 'i' } },
          { district: { $regex: '^\\s*Bogra\\s*$', $options: 'i' } },
        ],
      });
    });

    it('matches the officer district when its stored spelling differs in case', async () => {
      const lowerCaseOfficer = {
        ...approvedOfficerUser,
        id: '65f1a2b3c4d5e6f7a8b9c0e4',
        district: 'khulna',
      };
      vi.spyOn(User, 'findById').mockResolvedValue(lowerCaseOfficer as any);
      const findSpy = vi.spyOn(Farm, 'find').mockReturnValueOnce({
        sort: vi.fn().mockReturnThis(),
        skip: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValueOnce([]),
      } as any);
      vi.spyOn(Farm, 'countDocuments').mockResolvedValueOnce(0);

      const res = await request(app)
        .get('/api/farms?district=Khulna')
        .set('Authorization', `Bearer ${approvedOfficerToken}`);

      expect(res.status).toBe(200);
      expect(findSpy).toHaveBeenCalledWith({
        $or: [
          { assignedOfficer: lowerCaseOfficer.id },
          { owner: lowerCaseOfficer.id },
          { district: { $regex: '^\\s*Khulna\\s*$', $options: 'i' } },
          { district: { $regex: '^\\s*খুলনা\\s*$', $options: 'i' } },
        ],
      });
    });

    it('scopes an officer without a district to assigned/own farms only', async () => {
      const officerWithoutDistrict = {
        id: '65f1a2b3c4d5e6f7a8b9c0e3',
        role: 'officer',
        email: 'nodistrict@agromind.local',
        officerApproved: true,
        toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0e3', role: 'officer' }),
      };
      vi.spyOn(User, 'findById').mockResolvedValue(officerWithoutDistrict as any);
      const findSpy = vi.spyOn(Farm, 'find').mockReturnValueOnce({
        sort: vi.fn().mockReturnThis(),
        skip: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValueOnce([]),
      } as any);
      vi.spyOn(Farm, 'countDocuments').mockResolvedValueOnce(0);

      const res = await request(app)
        .get('/api/farms')
        .set('Authorization', `Bearer ${approvedOfficerToken}`);

      expect(res.status).toBe(200);
      expect(findSpy).toHaveBeenCalledWith({
        $or: [
          { assignedOfficer: officerWithoutDistrict.id },
          { owner: officerWithoutDistrict.id },
        ],
      });
    });
  });

  describe('GET /api/farms/:id', () => {
    it('returns 404 if farm not found', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
      vi.spyOn(Farm, 'findById').mockResolvedValueOnce(null);

      const res = await request(app)
        .get('/api/farms/65f1a2b3c4d5e6f7a8b9c099')
        .set('Authorization', `Bearer ${farmerToken}`);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });

    it('returns 403 if requested by another non-admin farmer', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(otherFarmerUser as any);
      const mockFarm = {
        id: '65f1a2b3c4d5e6f7a8b9c0f5',
        owner: farmerUser.id,
      };
      vi.spyOn(Farm, 'findById').mockResolvedValueOnce(mockFarm as any);

      const res = await request(app)
        .get('/api/farms/65f1a2b3c4d5e6f7a8b9c0f5')
        .set('Authorization', `Bearer ${otherFarmerToken}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('returns 200 when accessed by owner', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
      const mockFarm = {
        id: '65f1a2b3c4d5e6f7a8b9c0f5',
        name: 'Owner Farm',
        owner: farmerUser.id,
        toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0f5', name: 'Owner Farm' }),
      };
      vi.spyOn(Farm, 'findById').mockResolvedValueOnce(mockFarm as any);

      const res = await request(app)
        .get('/api/farms/65f1a2b3c4d5e6f7a8b9c0f5')
        .set('Authorization', `Bearer ${farmerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.name).toBe('Owner Farm');
    });

    it('blocks an unapproved officer from reading farm detail', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(unapprovedOfficerUser as any);
      const findSpy = vi.spyOn(Farm, 'findById');

      const res = await request(app)
        .get('/api/farms/65f1a2b3c4d5e6f7a8b9c0f5')
        .set('Authorization', `Bearer ${unapprovedOfficerToken}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('OFFICER_NOT_APPROVED');
      expect(findSpy).not.toHaveBeenCalled();
    });
  });

  describe('PATCH /api/farms/:id', () => {
    it('allows owner to update farm details', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
      const mockFarm = {
        id: '65f1a2b3c4d5e6f7a8b9c0f5',
        name: 'Old Name',
        owner: farmerUser.id,
        save: vi.fn().mockResolvedValue(true),
        toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0f5', name: 'Updated Name' }),
      };
      vi.spyOn(Farm, 'findById').mockResolvedValueOnce(mockFarm as any);

      const res = await request(app)
        .patch('/api/farms/65f1a2b3c4d5e6f7a8b9c0f5')
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({ name: 'Updated Name' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(mockFarm.save).toHaveBeenCalled();
    });

        it('updates the stored coordinates and marks the source as GPS', async () => {
          vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
          const mockFarm: any = {
            id: '65f1a2b3c4d5e6f7a8b9c0f5',
            name: 'Old Name',
            owner: farmerUser.id,
            location: { type: 'Point', coordinates: [89.377, 24.8465] },
            locationSource: 'district',
            save: vi.fn().mockResolvedValue(true),
            toJSON() {
              return { id: this.id, location: this.location, locationSource: this.locationSource };
            },
          };
          vi.spyOn(Farm, 'findById').mockResolvedValueOnce(mockFarm as any);

          const res = await request(app)
          .patch('/api/farms/65f1a2b3c4d5e6f7a8b9c0f5')
          .set('Authorization', `Bearer ${farmerToken}`)
          .send({
            location: { type: 'Point', coordinates: [89.401, 24.861] },
            locationSource: 'gps',
          });

          expect(res.status).toBe(200);
          expect(res.body.success).toBe(true);
          expect(mockFarm.location.coordinates).toEqual([89.401, 24.861]);
          expect(mockFarm.locationSource).toBe('gps');
          expect(mockFarm.save).toHaveBeenCalled();
        })

    it('blocks an approved officer from mutating a farm they do not own', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(approvedOfficerUser as any);
      const mockFarm = {
        id: '65f1a2b3c4d5e6f7a8b9c0f5',
        owner: farmerUser.id,
        save: vi.fn(),
      };
      vi.spyOn(Farm, 'findById').mockResolvedValueOnce(mockFarm as any);

      const res = await request(app)
        .patch('/api/farms/65f1a2b3c4d5e6f7a8b9c0f5')
        .set('Authorization', `Bearer ${approvedOfficerToken}`)
        .send({ name: 'Officer Edit' });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
      expect(mockFarm.save).not.toHaveBeenCalled();
    });

    it('adds a soil test to an existing farm that did not have one', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
      const mockFarm: any = {
        id: '65f1a2b3c4d5e6f7a8b9c0f5',
        name: 'Existing Farm',
        owner: farmerUser.id,
        save: vi.fn().mockResolvedValue(true),
        toJSON() {
          return { id: this.id, name: this.name, soilTest: this.soilTest };
        },
      };
      expect(mockFarm.soilTest).toBeUndefined();
      vi.spyOn(Farm, 'findById').mockResolvedValueOnce(mockFarm);

      const res = await request(app)
        .patch('/api/farms/65f1a2b3c4d5e6f7a8b9c0f5')
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({ soilTest: { ph: 6.8, nitrogenPpm: 35 } });

      expect(res.status).toBe(200);
      expect(mockFarm.save).toHaveBeenCalled();
      expect(mockFarm.soilTest).toMatchObject({ ph: 6.8, nitrogenPpm: 35 });
      expect(res.body.data.soilTest).toMatchObject({ ph: 6.8, nitrogenPpm: 35 });
    });

    it('updates an existing soil test without breaking farms that never had one', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
      const mockFarm: any = {
        id: '65f1a2b3c4d5e6f7a8b9c0f7',
        name: 'Farm With Soil Test',
        owner: farmerUser.id,
        soilTest: { ph: 5.9, nitrogenPpm: 30 },
        save: vi.fn().mockResolvedValue(true),
        toJSON() {
          return { id: this.id, name: this.name, soilTest: this.soilTest };
        },
      };
      vi.spyOn(Farm, 'findById').mockResolvedValueOnce(mockFarm);

      const res = await request(app)
        .patch('/api/farms/65f1a2b3c4d5e6f7a8b9c0f7')
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({ soilTest: { ph: 6.2, nitrogenPpm: 38 } });

      expect(res.status).toBe(200);
      expect(mockFarm.save).toHaveBeenCalled();
      expect(mockFarm.soilTest).toMatchObject({ ph: 6.2, nitrogenPpm: 38 });
      expect(res.body.data.soilTest).toMatchObject({ ph: 6.2, nitrogenPpm: 38 });
    });

    it('rejects an out-of-range soil test on update', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
      const mockFarm = {
        id: '65f1a2b3c4d5e6f7a8b9c0f5',
        owner: farmerUser.id,
        save: vi.fn(),
      };
      vi.spyOn(Farm, 'findById').mockResolvedValueOnce(mockFarm as any);

      const res = await request(app)
        .patch('/api/farms/65f1a2b3c4d5e6f7a8b9c0f5')
        .set('Authorization', `Bearer ${farmerToken}`)
        .send({ soilTest: { potassiumPpm: -1 } });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(mockFarm.save).not.toHaveBeenCalled();
    });
  });

  describe('DELETE /api/farms/:id', () => {
    it('deletes farm and cascades deletion of risks, advice, backtests, ledger, messages, notes, rotation', async () => {
      vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
      const mockFarm = {
        id: '65f1a2b3c4d5e6f7a8b9c0f5',
        owner: farmerUser.id,
      };
      vi.spyOn(Farm, 'findById').mockResolvedValueOnce(mockFarm as any);
      const deleteRiskSpy = vi.spyOn(RiskSnapshot, 'deleteMany').mockResolvedValueOnce({} as any);
      const findAdviceSpy = vi.spyOn(AdviceRecord, 'find').mockReturnValueOnce({
        select: vi.fn().mockReturnValue({
          lean: vi.fn().mockResolvedValue([{ _id: 'advice-1' }, { _id: 'advice-2' }]),
        }),
      } as any);
      const deleteFeedbackSpy = vi.spyOn(AdviceFeedback, 'deleteMany').mockResolvedValueOnce({} as any);
      const deleteAdviceSpy = vi.spyOn(AdviceRecord, 'deleteMany').mockResolvedValueOnce({} as any);
      const deleteBacktestSpy = vi.spyOn(BacktestRun, 'deleteMany').mockResolvedValueOnce({} as any);
      const deleteCareLogSpy = vi.spyOn(CropCareLog, 'deleteMany').mockResolvedValueOnce({} as any);
      const cascadeSpies = [
        LedgerEntry, FarmerNote, OfficerNote, OfficerMessage, RotationEvaluation, RotationPlan,
      ].map((model) => vi.spyOn(model, 'deleteMany').mockResolvedValueOnce({} as any));
      const deleteFarmSpy = vi.spyOn(Farm, 'findByIdAndDelete').mockResolvedValueOnce({} as any);

      const res = await request(app)
        .delete('/api/farms/65f1a2b3c4d5e6f7a8b9c0f5')
        .set('Authorization', `Bearer ${farmerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(findAdviceSpy).toHaveBeenCalledWith({ farm: mockFarm.id });
      expect(deleteFeedbackSpy).toHaveBeenCalledWith({
        adviceRecord: { $in: ['advice-1', 'advice-2'] },
      });
      expect(deleteRiskSpy).toHaveBeenCalledWith({ farm: mockFarm.id });
      expect(deleteAdviceSpy).toHaveBeenCalledWith({ farm: mockFarm.id });
      expect(deleteBacktestSpy).toHaveBeenCalledWith({ farm: mockFarm.id });
      expect(deleteCareLogSpy).toHaveBeenCalledWith({ farm: mockFarm.id });
      for (const spy of cascadeSpies) {
        expect(spy).toHaveBeenCalledWith({ farm: mockFarm.id });
      }
      expect(deleteFarmSpy).toHaveBeenCalledWith(mockFarm.id);
    });
  });
});
