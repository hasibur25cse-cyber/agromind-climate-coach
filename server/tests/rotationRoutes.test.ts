import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import { RotationPlan } from '../src/models/RotationPlan.js';
import { RotationEvaluation } from '../src/models/RotationEvaluation.js';
import { KnowledgeChunk } from '../src/models/KnowledgeChunk.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { fetchFieldMemory } from '../src/services/fieldMemory.js';
import { WeatherServiceError } from '../src/services/nasaPower.js';
import { suggestRotations } from '../src/risk/rotationSuggest.js';
import {
  evaluateRotation,
  evaluateRotationScenario,
  loadWaterNeeds,
} from '../src/risk/rotationEngine.js';

vi.mock('../src/services/fieldMemory.js', () => ({
  fetchFieldMemory: vi.fn(),
}));

vi.mock('../src/risk/rotationSuggest.js', () => ({
  suggestRotations: vi.fn(),
}));

vi.mock('../src/risk/rotationEngine.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/risk/rotationEngine.js')>();
  return {
    ...actual,
    evaluateRotation: vi.fn(),
    evaluateRotationScenario: vi.fn(),
    loadWaterNeeds: vi.fn(),
  };
});

const adminUser = {
  id: '65f1a2b3c4d5e6f7a8b9c0d3',
  _id: '65f1a2b3c4d5e6f7a8b9c0d3',
  role: 'admin',
  email: 'admin@agromind.local',
  officerApproved: true,
};

const sameDistrictOfficer = {
  id: '65f1a2b3c4d5e6f7a8b9c0d4',
  _id: '65f1a2b3c4d5e6f7a8b9c0d4',
  role: 'officer',
  email: 'officer.dhaka@agromind.local',
  district: 'Dhaka',
  officerApproved: true,
};

const otherDistrictOfficer = {
  id: '65f1a2b3c4d5e6f7a8b9c0d6',
  _id: '65f1a2b3c4d5e6f7a8b9c0d6',
  role: 'officer',
  email: 'officer.khulna@agromind.local',
  district: 'Khulna',
  officerApproved: true,
};

const unapprovedOfficer = {
  ...sameDistrictOfficer,
  id: '65f1a2b3c4d5e6f7a8b9c0d7',
  _id: '65f1a2b3c4d5e6f7a8b9c0d7',
  email: 'officer.pending@agromind.local',
  officerApproved: false,
};

const farmerUser = {
  id: '65f1a2b3c4d5e6f7a8b9c0d5',
  _id: '65f1a2b3c4d5e6f7a8b9c0d5',
  role: 'farmer',
  email: 'farmer@agromind.local',
  district: 'Dhaka',
};

const otherFarmer = {
  id: '65f1a2b3c4d5e6f7a8b9c0d8',
  _id: '65f1a2b3c4d5e6f7a8b9c0d8',
  role: 'farmer',
  email: 'other.farmer@agromind.local',
  district: 'Dhaka',
};

const farmId = '65f1a2b3c4d5e6f7a8b9c0d1';
const planId = '65f1a2b3c4d5e6f7a8b9c0e1';
const evaluationId = '65f1a2b3c4d5e6f7a8b9c0e2';

const farm = {
  id: farmId,
  _id: farmId,
  owner: '65f1a2b3c4d5e6f7a8b9c0d5',
  name: 'Real farm',
  district: 'Dhaka',
  upazila: 'Savar',
  assignedOfficer: null,
  location: { type: 'Point', coordinates: [90.4, 23.8] },
  crop: { name: 'rice', stage: 'flowering' },
};

const sequence = [{ cropName: 'Rice', cropKey: 'rice', startMonth: 7, endMonth: 10 }];

function planDocument(overrides: Record<string, unknown> = {}) {
  const value = {
    id: planId,
    _id: planId,
    farm: farmId,
    name: 'Test rotation',
    sequence,
    origin: 'farmer',
    ...overrides,
  };
  return {
    ...value,
    toJSON: () => value,
  };
}

function evaluationDocument(overrides: Record<string, unknown> = {}) {
  const value = {
    id: evaluationId,
    _id: evaluationId,
    farm: farmId,
    rotationPlan: planId,
    evaluatedAt: '2026-10-23T00:00:00.000Z',
    reliability: 'medium',
    reliabilityScore: 0.72,
    confidence: 'medium',
    confidenceReason: 'CONFIDENCE_MODERATE',
    yearsEvaluated: 30,
    yearsHeld: 20,
    yearsAtRisk: 8,
    yearsFailed: 2,
    cropStress: [],
    waterBudget: [],
    waterCoverage: 0.7,
    gapPeriods: [],
    ndvi: { available: false, composites: 0, meanNdvi: null, trend: null },
    evidenceCards: [],
    dataGaps: [],
    sensitivityNote: { code: 'no_dominant', params: {}, textEn: 'text', textBn: 'টেক্সট' },
    dataSources: [],
    ruleVersion: '1.0.0',
    retrospective: true,
    ...overrides,
  };
  return {
    ...value,
    toJSON: () => value,
  };
}

function mockEmptyPlans(): void {
  vi.spyOn(RotationPlan, 'find').mockReturnValue({
    sort: vi.fn().mockReturnValue({ limit: vi.fn().mockResolvedValue([]) }),
  } as never);
  vi.spyOn(RotationEvaluation, 'find').mockReturnValue({
    sort: vi.fn().mockReturnValue({
      select: vi.fn().mockResolvedValue([]),
    }),
  } as never);
}

function fieldMemory() {
  return {
    locationKey: '23.8,90.4',
    latitude: 23.8,
    longitude: 90.4,
    historyStart: '1981-01-01',
    historyEnd: '2026-10-22',
    yearsWithData: 45,
    monthly: [],
    stressMonths: [],
    gapPeriods: [],
    ndvi: { available: false, composites: 0, meanNdvi: null, trend: null },
    dataGaps: ['HISTORY_START_1981'],
    dataSources: [],
    historyDataset: {
      cacheStatus: 'fresh',
      sourceUrl: 'https://power.larc.nasa.gov/api/temporal/daily/point',
      retrievedAt: new Date('2026-10-23T00:00:00.000Z'),
    },
  };
}

function tokenFor(user: { id: string; role: string; email: string }): string {
  return jwt.sign({ userId: user.id, role: user.role, email: user.email }, env.JWT_SECRET);
}

function adminToken(): string {
  return tokenFor(adminUser);
}

function authAdmin(): void {
  vi.spyOn(User, 'findById').mockResolvedValue(adminUser as never);
  vi.spyOn(Farm, 'findById').mockResolvedValue(farm as never);
}

function mockUserAndFarm(
  user: Record<string, unknown>,
  farmOverride: Record<string, unknown> = farm,
): void {
  vi.spyOn(User, 'findById').mockResolvedValue(user as never);
  vi.spyOn(Farm, 'findById').mockResolvedValue(farmOverride as never);
}

beforeEach(() => {
  vi.restoreAllMocks();
  authAdmin();
  vi.spyOn(AuditLog, 'create').mockResolvedValue({} as never);
  vi.spyOn(RotationPlan, 'create').mockResolvedValue(planDocument() as never);
});

describe('Rotation API', () => {
  it('returns verified suggestions and records an audit event', async () => {
    vi.mocked(suggestRotations).mockResolvedValue({
      baseline: {
        id: 'rotation-rice-fallow-rice',
        name: 'Rice-fallow-rice',
        nameBn: 'ধান-পতিত-ধান',
        sequence,
        baseline: true,
        cropsPerYear: 2,
        waterDemandScore: 1,
        soilBenefit: 0,
        irrigationDependence: 1,
        rationaleEn: 'Baseline',
        rationaleBn: 'ভিত্তি',
        evidence: [],
        dataGaps: [],
      },
      alternatives: [],
      needsVerification: [],
      rankingBasis: 'save_water',
      constraints: {},
      noteEn: 'Note',
      noteBn: 'নোট',
    });

    const res = await request(app)
      .post(`/api/farms/${farmId}/rotation/suggest`)
      .set('Authorization', `Bearer ${adminToken()}`)
      .send({ priority: 'save_water' });

    expect(res.status).toBe(200);
    expect(res.body.data.baseline.id).toBe('rotation-rice-fallow-rice');
    expect(AuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'rotation_suggest', entity: 'farm', entityId: farmId }),
    );
  });

  it('rejects a crop name that cannot be resolved', async () => {
    const res = await request(app)
      .post(`/api/farms/${farmId}/rotation`)
      .set('Authorization', `Bearer ${adminToken()}`)
      .send({ name: 'Mystery plan', sequence: [{ cropName: 'Mystery crop', startMonth: 1, endMonth: 3 }] });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('CROP_KEY_UNRESOLVED');
    expect(RotationPlan.create).not.toHaveBeenCalled();
  });

  it('rejects a crop without a verified water-need coefficient', async () => {
    vi.mocked(loadWaterNeeds).mockResolvedValue(new Map());

    const res = await request(app)
      .post(`/api/farms/${farmId}/rotation`)
      .set('Authorization', `Bearer ${adminToken()}`)
      .send({
        name: 'Mustard plan',
        sequence: [{ cropName: 'Mustard', cropKey: 'mustard', startMonth: 11, endMonth: 2 }],
      });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('WATER_NEED_NOT_VERIFIED');
    expect(RotationPlan.create).not.toHaveBeenCalled();
  });

  it('creates a plan with the resolved crop key and verified source name', async () => {
    vi.mocked(loadWaterNeeds).mockResolvedValue(
      new Map([
        [
          'rice',
          {
            cropKey: 'rice',
            kcInitial: 1.05,
            kcMid: 1.2,
            kcEnd: 0.9,
            sourceName: 'FAO-56 Table 12',
            sourceUrl: 'https://www.fao.org/3/x0490e/x0490e0b.htm',
            retrievedAt: new Date('2026-10-23T00:00:00.000Z'),
          },
        ],
      ]),
    );
    vi.spyOn(RotationPlan, 'create').mockImplementation((async (input: Record<string, unknown>) =>
      planDocument(input)) as never);

    const res = await request(app)
      .post(`/api/farms/${farmId}/rotation`)
      .set('Authorization', `Bearer ${adminToken()}`)
      .send({ name: 'Test rotation', sequence });

    expect(res.status).toBe(201);
    expect(res.body.data.sequence[0].cropKey).toBe('rice');
    expect(res.body.data.sequence[0].waterNeedSource).toBe('FAO-56 Table 12');
    expect(RotationPlan.create).toHaveBeenCalledWith(
      expect.objectContaining({ farm: farmId, name: 'Test rotation', origin: 'farmer' }),
    );
    expect(AuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'rotation_plan_create', entity: 'rotation_plan' }),
    );
  });

  it('evaluates a saved plan and persists the evaluation', async () => {
    vi.spyOn(RotationPlan, 'findOne').mockResolvedValue(planDocument() as never);
    vi.mocked(fetchFieldMemory).mockResolvedValue(fieldMemory() as never);
    vi.mocked(evaluateRotation).mockResolvedValue(evaluationDocument() as never);
    vi.spyOn(RotationEvaluation, 'create').mockResolvedValue(evaluationDocument() as never);

    const res = await request(app)
      .post(`/api/farms/${farmId}/rotation/${planId}/evaluate`)
      .set('Authorization', `Bearer ${adminToken()}`);

    expect(res.status).toBe(201);
    expect(res.body.data.id).toBe(evaluationId);
    expect(fetchFieldMemory).toHaveBeenCalledWith({ latitude: 23.8, longitude: 90.4 });
    expect(RotationEvaluation.create).toHaveBeenCalledWith(
      expect.objectContaining({ farm: farmId, rotationPlan: planId }),
    );
    expect(AuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'rotation_evaluate', entity: 'rotation_plan' }),
    );
  });

  it('returns a hypothetical scenario without persisting an evaluation', async () => {
    vi.spyOn(RotationPlan, 'findOne').mockResolvedValue(planDocument() as never);
    vi.spyOn(RotationEvaluation, 'create').mockResolvedValue(evaluationDocument() as never);
    vi.mocked(fetchFieldMemory).mockResolvedValue(fieldMemory() as never);
    vi.mocked(evaluateRotationScenario).mockResolvedValue({
      hypothetical: true,
      labelEn: 'Hypothetical scenario — not a forecast',
      labelBn: 'কাল্পনিক দৃশ্যকল্প — পূর্বাভাস নয়',
      scenario: { rainfallChangePercent: 10, temperatureChangeC: 1 },
      evaluation: evaluationDocument() as never,
    });

    const res = await request(app)
      .post(`/api/farms/${farmId}/rotation/${planId}/scenario`)
      .set('Authorization', `Bearer ${adminToken()}`)
      .send({ rainfallChangePercent: 10, temperatureChangeC: 1 });

    expect(res.status).toBe(200);
    expect(res.body.data.hypothetical).toBe(true);
    expect(res.body.data.labelBn).toContain('কাল্পনিক');
    expect(evaluateRotationScenario).toHaveBeenCalledWith(
      expect.objectContaining({ scenario: { rainfallChangePercent: 10, temperatureChangeC: 1 } }),
    );
    expect(RotationEvaluation.create).not.toHaveBeenCalled();
    expect(AuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'rotation_scenario', entityId: planId }),
    );
  });

  it('rejects out-of-range scenario deltas', async () => {
    const res = await request(app)
      .post(`/api/farms/${farmId}/rotation/${planId}/scenario`)
      .set('Authorization', `Bearer ${adminToken()}`)
      .send({ rainfallChangePercent: 500, temperatureChangeC: 30 });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns the latest evaluation in the plans list', async () => {
    vi.spyOn(RotationPlan, 'find').mockReturnValue({
      sort: vi.fn().mockReturnValue({ limit: vi.fn().mockResolvedValue([planDocument()]) }),
    } as never);
    vi.spyOn(RotationEvaluation, 'find').mockReturnValue({
      sort: vi.fn().mockReturnValue({
        select: vi.fn().mockResolvedValue([evaluationDocument()]),
      }),
    } as never);

    const res = await request(app)
      .get(`/api/farms/${farmId}/rotation`)
      .set('Authorization', `Bearer ${adminToken()}`);

    expect(res.status).toBe(200);
    expect(res.body.data[0].latestEvaluation.id).toBe(evaluationId);
  });

  it('requires an evaluation before exporting', async () => {
    vi.spyOn(RotationPlan, 'findOne').mockResolvedValue(planDocument() as never);
    vi.spyOn(RotationEvaluation, 'findOne').mockReturnValue({
      sort: vi.fn().mockResolvedValue(null),
    } as never);

    const res = await request(app)
      .get(`/api/farms/${farmId}/rotation/${planId}/export`)
      .set('Authorization', `Bearer ${adminToken()}`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('EVALUATION_REQUIRED');
  });

  it('exports a JSON file with the bilingual disclaimer', async () => {
    vi.spyOn(RotationPlan, 'findOne').mockResolvedValue(planDocument() as never);
    vi.spyOn(RotationEvaluation, 'findOne').mockReturnValue({
      sort: vi.fn().mockResolvedValue(evaluationDocument()),
    } as never);

    const res = await request(app)
      .get(`/api/farms/${farmId}/rotation/${planId}/export`)
      .set('Authorization', `Bearer ${adminToken()}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain('attachment; filename="rotation-');
    expect(res.body.disclaimer.bn).toContain('সহায়ক টুল');
    expect(res.body.plan.id).toBe(planId);
    expect(res.body.evaluation.id).toBe(evaluationId);
    expect(AuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'rotation_export', entity: 'rotation_plan' }),
    );
  });

  describe('farm access control', () => {
    it('requires authentication', async () => {
      const res = await request(app).get(`/api/farms/${farmId}/rotation`);

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it('allows an approved officer in the farm district to read plans', async () => {
      mockUserAndFarm(sameDistrictOfficer);
      mockEmptyPlans();

      const res = await request(app)
        .get(`/api/farms/${farmId}/rotation`)
        .set('Authorization', `Bearer ${tokenFor(sameDistrictOfficer)}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([]);
    });

    it('blocks an approved officer from another district', async () => {
      mockUserAndFarm(otherDistrictOfficer);
      const findSpy = vi.spyOn(RotationPlan, 'find');

      const res = await request(app)
        .get(`/api/farms/${farmId}/rotation`)
        .set('Authorization', `Bearer ${tokenFor(otherDistrictOfficer)}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
      expect(findSpy).not.toHaveBeenCalled();
    });

    it('allows an officer assigned across districts', async () => {
      mockUserAndFarm(otherDistrictOfficer, {
        ...farm,
        district: 'Khulna',
        assignedOfficer: otherDistrictOfficer.id,
      });
      mockEmptyPlans();

      const res = await request(app)
        .get(`/api/farms/${farmId}/rotation`)
        .set('Authorization', `Bearer ${tokenFor(otherDistrictOfficer)}`);

      expect(res.status).toBe(200);
    });

    it('blocks an unapproved officer before reading plans', async () => {
      mockUserAndFarm(unapprovedOfficer);
      const findSpy = vi.spyOn(RotationPlan, 'find');

      const res = await request(app)
        .get(`/api/farms/${farmId}/rotation`)
        .set('Authorization', `Bearer ${tokenFor(unapprovedOfficer)}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('OFFICER_NOT_APPROVED');
      expect(findSpy).not.toHaveBeenCalled();
    });

    it('allows the owner farmer and blocks a different farmer', async () => {
      mockUserAndFarm(farmerUser);
      mockEmptyPlans();

      const ownerRes = await request(app)
        .get(`/api/farms/${farmId}/rotation`)
        .set('Authorization', `Bearer ${tokenFor(farmerUser)}`);
      expect(ownerRes.status).toBe(200);

      mockUserAndFarm(otherFarmer);
      const otherRes = await request(app)
        .get(`/api/farms/${farmId}/rotation`)
        .set('Authorization', `Bearer ${tokenFor(otherFarmer)}`);
      expect(otherRes.status).toBe(403);
      expect(otherRes.body.error.code).toBe('FORBIDDEN');
    });

    it('blocks an officer from evaluating a cross-district plan', async () => {
      mockUserAndFarm(otherDistrictOfficer);
      const findOneSpy = vi.spyOn(RotationPlan, 'findOne');

      const res = await request(app)
        .post(`/api/farms/${farmId}/rotation/${planId}/evaluate`)
        .set('Authorization', `Bearer ${tokenFor(otherDistrictOfficer)}`);

      expect(res.status).toBe(403);
      expect(findOneSpy).not.toHaveBeenCalled();
    });
  });

  describe('rotation edge cases', () => {
    it('rejects a sequence longer than six crops', async () => {
      const res = await request(app)
        .post(`/api/farms/${farmId}/rotation`)
        .set('Authorization', `Bearer ${adminToken()}`)
        .send({
          name: 'Too many crops',
          sequence: Array.from({ length: 7 }, () => ({
            cropName: 'Rice',
            cropKey: 'rice',
            startMonth: 1,
            endMonth: 2,
          })),
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects an invalid month and an empty sequence', async () => {
      const invalidMonth = await request(app)
        .post(`/api/farms/${farmId}/rotation`)
        .set('Authorization', `Bearer ${adminToken()}`)
        .send({
          name: 'Bad month',
          sequence: [{ cropName: 'Rice', cropKey: 'rice', startMonth: 13, endMonth: 2 }],
        });
      expect(invalidMonth.status).toBe(400);

      const empty = await request(app)
        .post(`/api/farms/${farmId}/rotation`)
        .set('Authorization', `Bearer ${adminToken()}`)
        .send({ name: 'Empty', sequence: [] });
      expect(empty.status).toBe(400);
    });

    it('rejects an unverified knowledge chunk attachment', async () => {
      vi.mocked(loadWaterNeeds).mockResolvedValue(
        new Map([
          [
            'rice',
            {
              cropKey: 'rice',
              kcInitial: 1.05,
              kcMid: 1.2,
              kcEnd: 0.9,
              sourceName: 'FAO-56 Table 12',
              sourceUrl: 'https://www.fao.org/3/x0490e/x0490e0b.htm',
              retrievedAt: new Date('2026-10-23T00:00:00.000Z'),
            },
          ],
        ]),
      );
      vi.spyOn(KnowledgeChunk, 'findOne').mockReturnValue({
        select: vi.fn().mockResolvedValue(null),
      } as never);

      const res = await request(app)
        .post(`/api/farms/${farmId}/rotation`)
        .set('Authorization', `Bearer ${adminToken()}`)
        .send({
          name: 'Unverified source plan',
          sequence,
          knowledgeChunk: '65f1a2b3c4d5e6f7a8b9c0e9',
        });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('KNOWLEDGE_CHUNK_NOT_VERIFIED');
      expect(RotationPlan.create).not.toHaveBeenCalled();
    });

    it('always stores the verified water-need source, not a client override', async () => {
      vi.mocked(loadWaterNeeds).mockResolvedValue(
        new Map([
          [
            'rice',
            {
              cropKey: 'rice',
              kcInitial: 1.05,
              kcMid: 1.2,
              kcEnd: 0.9,
              sourceName: 'FAO-56 Table 12',
              sourceUrl: 'https://www.fao.org/3/x0490e/x0490e0b.htm',
              retrievedAt: new Date('2026-10-23T00:00:00.000Z'),
            },
          ],
        ]),
      );
      vi.spyOn(RotationPlan, 'create').mockImplementation((async (input: Record<string, unknown>) =>
        planDocument(input)) as never);

      const res = await request(app)
        .post(`/api/farms/${farmId}/rotation`)
        .set('Authorization', `Bearer ${adminToken()}`)
        .send({
          name: 'Source override attempt',
          sequence: [{ ...sequence[0], waterNeedSource: 'Unverified client claim' }],
        });

      expect(res.status).toBe(201);
      expect(RotationPlan.create).toHaveBeenCalledWith(
        expect.objectContaining({
          sequence: [
            expect.objectContaining({ waterNeedSource: 'FAO-56 Table 12' }),
          ],
        }),
      );
    });

    it('returns 404 when a plan belongs to another farm', async () => {
      vi.spyOn(RotationPlan, 'findOne').mockResolvedValue(null);

      const res = await request(app)
        .get(`/api/farms/${farmId}/rotation/${planId}`)
        .set('Authorization', `Bearer ${adminToken()}`);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });

    it('returns 404 when an evaluation does not exist', async () => {
      vi.spyOn(RotationPlan, 'findOne').mockResolvedValue(planDocument() as never);
      vi.spyOn(RotationEvaluation, 'findOne').mockReturnValue({
        sort: vi.fn().mockResolvedValue(null),
      } as never);

      const res = await request(app)
        .get(`/api/farms/${farmId}/rotation/${planId}/evaluation`)
        .set('Authorization', `Bearer ${adminToken()}`);

      expect(res.status).toBe(404);
    });

    it('returns 404 when exporting an unknown plan', async () => {
      vi.spyOn(RotationPlan, 'findOne').mockResolvedValue(null);

      const res = await request(app)
        .get(`/api/farms/${farmId}/rotation/${planId}/export`)
        .set('Authorization', `Bearer ${adminToken()}`);

      expect(res.status).toBe(404);
    });

    it('forwards NASA weather failures during evaluation', async () => {
      vi.spyOn(RotationPlan, 'findOne').mockResolvedValue(planDocument() as never);
      vi.spyOn(RotationEvaluation, 'create').mockResolvedValue(evaluationDocument() as never);
      vi.mocked(fetchFieldMemory).mockRejectedValue(
        new WeatherServiceError('NASA POWER unavailable', 502, 'NASA_UNREACHABLE'),
      );

      const res = await request(app)
        .post(`/api/farms/${farmId}/rotation/${planId}/evaluate`)
        .set('Authorization', `Bearer ${adminToken()}`);

      expect(res.status).toBe(502);
      expect(res.body.error.code).toBe('NASA_UNREACHABLE');
      expect(RotationEvaluation.create).not.toHaveBeenCalled();
    });
  });
});
