import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import { RiskSnapshot } from '../src/models/RiskSnapshot.js';
import { CropCareLog } from '../src/models/CropCareLog.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { env } from '../src/config/env.js';

describe('Phase 2 crop entries, history, care log and officer summary', () => {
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

  const approvedOfficerUser = {
    id: '65f1a2b3c4d5e6f7a8b9c0e2',
    role: 'officer',
    email: 'officer@agromind.local',
    district: 'Bogra',
    officerApproved: true,
    toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0e2', role: 'officer', email: 'officer@agromind.local' }),
  };

  const otherDistrictOfficerUser = {
    id: '65f1a2b3c4d5e6f7a8b9c0e5',
    role: 'officer',
    email: 'dhaka-officer@agromind.local',
    district: 'Dhaka',
    officerApproved: true,
    toJSON: () => ({ id: '65f1a2b3c4d5e6f7a8b9c0e5', role: 'officer', email: 'dhaka-officer@agromind.local' }),
  };

  const farmId = '65f1a2b3c4d5e6f7a8b9c0f5';
  const riceCropId = '65f1a2b3c4d5e6f7a8b9c0f1';
  const wheatCropId = '65f1a2b3c4d5e6f7a8b9c0f2';
  const unknownCropId = '65f1a2b3c4d5e6f7a8b9c0f9';
  const careLogId = '65f1a2b3c4d5e6f7a8b9c0a1';

  const farmerToken = jwt.sign(
    { userId: farmerUser.id, role: farmerUser.role, email: farmerUser.email },
    env.JWT_SECRET,
  );
  const otherFarmerToken = jwt.sign(
    { userId: otherFarmerUser.id, role: otherFarmerUser.role, email: otherFarmerUser.email },
    env.JWT_SECRET,
  );
  const officerToken = jwt.sign(
    { userId: approvedOfficerUser.id, role: approvedOfficerUser.role, email: approvedOfficerUser.email },
    env.JWT_SECRET,
  );
  const otherDistrictOfficerToken = jwt.sign(
    {
      userId: otherDistrictOfficerUser.id,
      role: otherDistrictOfficerUser.role,
      email: otherDistrictOfficerUser.email,
    },
    env.JWT_SECRET,
  );

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(AuditLog, 'create').mockResolvedValue({} as any);
  });

  /** Fresh mock farm with two crop entries, mirroring the real Farm shape. */
  const makeFarm = () => {
    const farm: any = {
      _id: farmId,
      id: farmId,
      owner: farmerUser.id,
      name: 'Bogra Paddy Field',
      district: 'Bogra',
      upazila: 'Sherpur',
      ownerName: 'Karim Uddin',
      ownerPhone: '01700000000',
      assignedOfficer: null,
      crops: [
        {
          _id: riceCropId,
          name: 'Rice',
          variety: 'BRRI dhan28',
          areaValue: 60,
          areaUnit: 'decimal',
          plantingDate: '2026-01-10',
          stage: 'vegetative',
          expectedHarvestDate: '2026-05-10',
          nextTask: { type: 'irrigation', date: '2026-02-01', note: 'First irrigation' },
        },
        {
          _id: wheatCropId,
          name: 'Wheat',
          variety: 'BARI Gom 33',
          areaValue: 40,
          areaUnit: 'bigha',
          plantingDate: '2026-01-05',
          stage: 'sowing',
        },
      ],
      cropHistory: [],
      save: vi.fn().mockResolvedValue(true),
      toJSON() {
        return {
          id: this.id,
          owner: this.owner,
          name: this.name,
          district: this.district,
          upazila: this.upazila,
          ownerName: this.ownerName,
          ownerPhone: this.ownerPhone,
          crops: this.crops,
          cropHistory: this.cropHistory,
        };
      },
    };
    return farm;
  };

  it('creates a farm with crop entries and owner contact fields', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
    const payload = {
      name: 'Bogra Paddy Field',
      location: { type: 'Point', coordinates: [89.377, 24.8465] },
      district: 'Bogra',
      upazila: 'Sherpur',
      sizeInDecimal: 100,
      crop: { name: 'Rice', variety: 'BRRI dhan28', plantingDate: '2026-01-10', stage: 'vegetative' },
      ownerName: 'Karim Uddin',
      ownerPhone: '01700000000',
      crops: [
        {
          name: 'Rice',
          variety: 'BRRI dhan28',
          areaValue: 60,
          areaUnit: 'decimal',
          plantingDate: '2026-01-10',
          stage: 'vegetative',
          expectedHarvestDate: '2026-05-10',
          nextTask: { type: 'irrigation', date: '2026-02-01', note: 'First irrigation' },
        },
        {
          name: 'Wheat',
          variety: 'BARI Gom 33',
          areaValue: 40,
          areaUnit: 'bigha',
          plantingDate: '2026-01-05',
          stage: 'sowing',
        },
      ],
    };
    const mockCreatedFarm = {
      id: farmId,
      owner: farmerUser.id,
      ...payload,
      toJSON: () => ({ id: farmId, owner: farmerUser.id, ...payload }),
    };
    vi.spyOn(Farm, 'create').mockResolvedValueOnce(mockCreatedFarm as any);

    const res = await request(app)
      .post('/api/farms')
      .set('Authorization', `Bearer ${farmerToken}`)
      .send(payload);

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.crops).toHaveLength(2);
    expect(res.body.data.crops[0].name).toBe('Rice');
    expect(res.body.data.ownerName).toBe('Karim Uddin');
    expect(res.body.data.ownerPhone).toBe('01700000000');
    expect(Farm.create).toHaveBeenCalledWith(
      expect.objectContaining({
        owner: farmerUser.id,
        ownerName: 'Karim Uddin',
        ownerPhone: '01700000000',
        crops: expect.any(Array),
      }),
    );
  });

  it('archives a crop entry into cultivation history instead of deleting it', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
    const mockFarm = makeFarm();
    vi.spyOn(Farm, 'findById').mockResolvedValueOnce(mockFarm as any);

    const res = await request(app)
      .post(`/api/farms/${farmId}/crops/${riceCropId}/archive`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send();

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    // The January planting derives the rabi season.
    expect(res.body.data.crops).toHaveLength(1);
    expect(res.body.data.crops[0].name).toBe('Wheat');
    expect(res.body.data.cropHistory).toHaveLength(1);
    expect(res.body.data.cropHistory[0].name).toBe('Rice');
    expect(res.body.data.cropHistory[0].season).toBe('rabi');
    expect(res.body.data.cropHistory[0].year).toBe(new Date().getFullYear());
    expect(mockFarm.save).toHaveBeenCalled();
    expect(AuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'farm_crop_archive', entity: 'farm', entityId: farmId }),
    );
  });

  it('blocks another farmer from archiving a crop', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(otherFarmerUser as any);
    vi.spyOn(Farm, 'findById').mockResolvedValueOnce(makeFarm() as any);

    const res = await request(app)
      .post(`/api/farms/${farmId}/crops/${riceCropId}/archive`)
      .set('Authorization', `Bearer ${otherFarmerToken}`)
      .send();

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('returns 404 when archiving an unknown crop entry', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
    vi.spyOn(Farm, 'findById').mockResolvedValueOnce(makeFarm() as any);

    const res = await request(app)
      .post(`/api/farms/${farmId}/crops/${unknownCropId}/archive`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send();

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('adds, lists and deletes care-log entries for a crop', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
    const mockFarm = makeFarm();
    vi.spyOn(Farm, 'findById').mockResolvedValue(mockFarm as any);

    // In-memory care-log store backing the CropCareLog mocks.
    const careLogs: any[] = [];
    vi.spyOn(CropCareLog, 'create').mockImplementation(async (doc: any) => {
      const entry = {
        _id: careLogId,
        ...doc,
        createdAt: new Date('2026-02-01T00:00:00.000Z'),
        updatedAt: new Date('2026-02-01T00:00:00.000Z'),
        toJSON() {
          return {
            id: this._id,
            farm: this.farm,
            cropId: this.cropId,
            cropName: this.cropName,
            author: this.author,
            type: this.type,
            date: this.date,
            note: this.note,
          };
        },
      };
      careLogs.push(entry);
      return entry;
    });
    vi.spyOn(CropCareLog, 'find').mockReturnValue({
      sort: () => ({ limit: () => ({ lean: () => Promise.resolve(careLogs.map((log) => ({ ...log }))) }) }),
    } as any);
    vi.spyOn(CropCareLog, 'findOneAndDelete').mockImplementation((async (filter: any) => {
      const index = careLogs.findIndex((log) => String(log._id) === String(filter._id));
      if (index === -1) return null;
      return careLogs.splice(index, 1)[0];
    }) as any);

    const addRes = await request(app)
      .post(`/api/farms/${farmId}/crops/${riceCropId}/care-log`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ type: 'fertilizer', date: '2026-02-01', note: 'Applied urea 5 kg' });

    expect(addRes.status).toBe(201);
    expect(addRes.body.success).toBe(true);
    expect(addRes.body.data.type).toBe('fertilizer');
    expect(addRes.body.data.cropName).toBe('Rice');
    expect(addRes.body.data.note).toBe('Applied urea 5 kg');

    const listRes = await request(app)
      .get(`/api/farms/${farmId}/crops/${riceCropId}/care-log`)
      .set('Authorization', `Bearer ${farmerToken}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].type).toBe('fertilizer');

    const deleteRes = await request(app)
      .delete(`/api/farms/${farmId}/crops/${riceCropId}/care-log/${careLogId}`)
      .set('Authorization', `Bearer ${farmerToken}`);

    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.success).toBe(true);
    expect(deleteRes.body.message).toBe('Care log entry deleted');

    const emptyRes = await request(app)
      .get(`/api/farms/${farmId}/crops/${riceCropId}/care-log`)
      .set('Authorization', `Bearer ${farmerToken}`);

    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body.data).toHaveLength(0);
  });

  it('returns 404 when adding a care entry for an unknown crop', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
    vi.spyOn(Farm, 'findById').mockResolvedValueOnce(makeFarm() as any);

    const res = await request(app)
      .post(`/api/farms/${farmId}/crops/${unknownCropId}/care-log`)
      .set('Authorization', `Bearer ${farmerToken}`)
      .send({ type: 'observation', note: 'Checked the field' });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('gives an officer a one-glance summary with owner, crops, history and risk', async () => {
    const mockFarm = makeFarm();
    mockFarm.cropHistory = [
      {
        name: 'Mustard',
        variety: 'BARI Sarisha 14',
        areaValue: 20,
        areaUnit: 'decimal',
        plantingDate: '2025-11-01',
        harvestDate: new Date('2026-02-15T00:00:00.000Z'),
        season: 'rabi',
        year: 2026,
      },
    ];
    vi.spyOn(Farm, 'findById').mockResolvedValueOnce(mockFarm as any);
    vi.spyOn(User, 'findById').mockImplementation((id: any) => {
      if (String(id) === approvedOfficerUser.id) return approvedOfficerUser as any;
      if (String(id) === farmerUser.id) {
        return {
          select: vi.fn().mockResolvedValue({
            name: 'Karim Uddin',
            email: 'farmer@agromind.local',
            phone: '01700000000',
            district: 'Bogra',
            language: 'bn',
          }),
        } as any;
      }
      return null as any;
    });
    vi.spyOn(RiskSnapshot, 'aggregate').mockResolvedValue([
      {
        _id: { farm: farmId, riskType: 'heat' },
        level: 'high',
        score: 0.9,
        computedAt: new Date('2026-06-01T00:00:00.000Z'),
        ruleId: 'heat-v1',
      },
      {
        _id: { farm: farmId, riskType: 'drought' },
        level: 'moderate',
        score: 0.5,
        computedAt: new Date('2026-06-01T00:00:00.000Z'),
        ruleId: 'drought-v1',
      },
    ] as any);

    const res = await request(app)
      .get(`/api/officer/farms/${farmId}/summary`)
      .set('Authorization', `Bearer ${officerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.contactName).toBe('Karim Uddin');
    expect(res.body.data.contactPhone).toBe('01700000000');
    expect(res.body.data.owner.name).toBe('Karim Uddin');
    expect(res.body.data.owner.phone).toBe('01700000000');
    expect(res.body.data.farm.crops).toHaveLength(2);
    expect(res.body.data.farm.cropHistory).toHaveLength(1);
    expect(res.body.data.highestRiskLevel).toBe('high');
    expect(res.body.data.levels).toEqual({ heat: 'high', drought: 'moderate' });
    expect(res.body.data.evaluatedAt).toBe('2026-06-01T00:00:00.000Z');
  });

  it('blocks an officer from another district and farmers from the summary', async () => {
    vi.spyOn(Farm, 'findById').mockResolvedValue(makeFarm() as any);

    vi.spyOn(User, 'findById').mockResolvedValue(otherDistrictOfficerUser as any);
    const officerRes = await request(app)
      .get(`/api/officer/farms/${farmId}/summary`)
      .set('Authorization', `Bearer ${otherDistrictOfficerToken}`);

    expect(officerRes.status).toBe(403);
    expect(officerRes.body.error.code).toBe('FORBIDDEN');

    vi.spyOn(User, 'findById').mockResolvedValue(farmerUser as any);
    const farmerRes = await request(app)
      .get(`/api/officer/farms/${farmId}/summary`)
      .set('Authorization', `Bearer ${farmerToken}`);

    expect(farmerRes.status).toBe(403);
    expect(farmerRes.body.error.code).toBe('FORBIDDEN');
  });
});
