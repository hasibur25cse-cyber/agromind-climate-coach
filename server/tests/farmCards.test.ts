import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import { LedgerEntry } from '../src/models/LedgerEntry.js';
import { RiskSnapshot } from '../src/models/RiskSnapshot.js';
import { env } from '../src/config/env.js';
import { getNdviSummary } from '../src/services/modisNdvi.js';
import {
  computeCreditReadiness,
  computeSustainability,
  type CreditInputs,
} from '../src/services/farmCards.js';

// The MODIS service is mocked: these tests cover score computation and
// access rules, never the live ORNL DAAC API.
vi.mock('../src/services/modisNdvi.js', () => ({
  getNdviSummary: vi.fn(),
}));

const FARM_ID = '65f1a2b3c4d5e6f7a8b9c0f1';
const OWNER_ID = '65f1a2b3c4d5e6f7a8b9c0d1';
const OTHER_FARMER_ID = '65f1a2b3c4d5e6f7a8b9c0d9';
const OFFICER_ID = '65f1a2b3c4d5e6f7a8b9c0e2';

function makeUser(id: string, role: string, district?: string) {
  return {
    id,
    role,
    email: `${id}@agromind.local`,
    district,
    officerApproved: role === 'officer' ? true : undefined,
    toJSON: () => ({ id, role }),
  };
}

const owner = makeUser(OWNER_ID, 'farmer', 'Bogura');
const otherFarmer = makeUser(OTHER_FARMER_ID, 'farmer', 'Bogura');
const officerSameDistrict = makeUser(OFFICER_ID, 'officer', 'Bogura');
const officerOtherDistrict = makeUser(OFFICER_ID, 'officer', 'Khulna');

function tokenFor(user: { id: string; role: string; email: string }) {
  return jwt.sign({ userId: user.id, role: user.role, email: user.email }, env.JWT_SECRET);
}

function makeFarm(overrides: Record<string, unknown> = {}) {
  return {
    id: FARM_ID,
    owner: { toString: () => OWNER_ID },
    district: 'Bogura',
    assignedOfficer: undefined,
    location: { type: 'Point', coordinates: [89.37, 24.85] },
    locationSource: 'gps',
    sizeInDecimal: 120,
    soilType: 'loam',
    waterSource: 'tube well',
    soilTest: { ph: 6.4, nitrogenPpm: 42, sourceNote: 'Upazila soil lab' },
    crop: { name: 'Boro rice' },
    crops: [{ name: 'Boro rice' }, { name: 'Potato' }],
    cropHistory: [
      { name: 'Aman rice', season: 'kharif2', year: 2025 },
      { name: 'Mustard', season: 'rabi', year: 2025 },
    ],
    sustainabilityPractices: ['organic_manure', 'crop_rotation'],
    save: vi.fn().mockResolvedValue(true),
    toJSON: () => ({ id: FARM_ID }),
    ...overrides,
  };
}

const ledgerEntries = [
  { type: 'income', amountTk: 45000, date: new Date('2026-12-01T00:00:00.000Z') },
  { type: 'expense', amountTk: 6500, date: new Date('2026-11-15T00:00:00.000Z') },
  { type: 'expense', amountTk: 8000, date: new Date('2026-11-20T00:00:00.000Z') },
];

function mockLedger(entries: unknown[]) {
  const lean = vi.fn().mockResolvedValue(entries);
  const select = vi.fn().mockReturnValue({ lean });
  return vi.spyOn(LedgerEntry, 'find').mockReturnValue({ select } as never);
}

const ndviAvailable = {
  available: true,
  composites: 10,
  meanNdvi: 0.56,
  trend: 0.02,
  startDate: '2026-01-01',
  endDate: '2026-12-01',
  observations: Array.from({ length: 10 }, (_, i) => ({
    date: `2026-0${(i % 9) + 1}-01`,
    ndvi: 0.56,
  })),
  sourceName: 'MODIS MOD13Q1 NDVI (ORNL DAAC)',
  sourceUrl: 'https://modis.ornl.gov/rst/api/v1/MOD13Q1/subset?example',
  retrievedAt: new Date('2026-12-11T00:00:00.000Z'),
};

const emptyProfile = {
  hasSize: false,
  hasSoilType: false,
  hasWaterSource: false,
  hasSoilTest: false,
  hasPreciseLocation: false,
};

describe('computeCreditReadiness', () => {
  it('empty records score zero with every component present', () => {
    const result = computeCreditReadiness({
      ledgerEntries: [],
      currentCropCount: 0,
      historySeasonCount: 0,
      riskSnapshotCount: 0,
      profile: emptyProfile,
    });
    expect(result.score).toBe(0);
    expect(result.maxScore).toBe(100);
    expect(result.band).toBe('building');
    expect(result.components.map((c) => c.key)).toEqual([
      'ledgerRecords',
      'incomeRecords',
      'farmingHistory',
      'riskHistory',
      'farmProfile',
    ]);
    expect(result.components.reduce((sum, c) => sum + c.maxPoints, 0)).toBe(100);
  });

  it('full records score 100', () => {
    const entries = Array.from({ length: 20 }, (_, i) => ({
      type: i < 6 ? 'income' : 'expense',
      amountTk: i < 6 ? 10000 : 1000,
      date: new Date(Date.UTC(2026, i % 6, 15)),
    }));
    const result = computeCreditReadiness({
      ledgerEntries: entries,
      currentCropCount: 3,
      historySeasonCount: 4,
      riskSnapshotCount: 12,
      profile: {
        hasSize: true,
        hasSoilType: true,
        hasWaterSource: true,
        hasSoilTest: true,
        hasPreciseLocation: true,
      },
    });
    expect(result.score).toBe(100);
    expect(result.band).toBe('strong');
  });

  it('partial records match the documented weights exactly', () => {
    const entries = Array.from({ length: 10 }, (_, i) => ({
      type: 'expense',
      amountTk: 1000,
      date: new Date(Date.UTC(2026, i % 3, 10)),
    }));
    const input: CreditInputs = {
      ledgerEntries: entries,
      currentCropCount: 1,
      historySeasonCount: 2,
      riskSnapshotCount: 6,
      profile: { ...emptyProfile, hasSize: true, hasSoilType: true, hasSoilTest: true },
    };
    const result = computeCreditReadiness(input);
    const byKey = Object.fromEntries(result.components.map((c) => [c.key, c]));
    // 10/20*18 + 3/6*12 = 15; no income = 0; 2/4*15 + 1/3*10 = 10.83 -> 11;
    // 6/12*15 = 7.5 -> 8; 3 profile fields * 2 = 6.
    expect(byKey.ledgerRecords.points).toBe(15);
    expect(byKey.ledgerRecords.detail).toEqual({ entries: 10, months: 3 });
    expect(byKey.incomeRecords.points).toBe(0);
    expect(byKey.farmingHistory.points).toBe(11);
    expect(byKey.riskHistory.points).toBe(8);
    expect(byKey.farmProfile.points).toBe(6);
    expect(result.score).toBe(40);
    expect(result.band).toBe('developing');
  });

  it('recorded loss earns fewer income points than recorded profit', () => {
    const base: CreditInputs = {
      ledgerEntries: [
        { type: 'income', amountTk: 5000, date: '2026-12-01' },
        { type: 'expense', amountTk: 9000, date: '2026-11-01' },
      ],
      currentCropCount: 0,
      historySeasonCount: 0,
      riskSnapshotCount: 0,
      profile: emptyProfile,
    };
    const loss = computeCreditReadiness(base);
    const profit = computeCreditReadiness({
      ...base,
      ledgerEntries: [
        { type: 'income', amountTk: 15000, date: '2026-12-01' },
        { type: 'expense', amountTk: 9000, date: '2026-11-01' },
      ],
    });
    const incomePoints = (r: typeof loss) =>
      r.components.find((c) => c.key === 'incomeRecords')!.points;
    // 1/6*12 = 2, plus 4 for a recorded loss vs 8 for a recorded profit.
    expect(incomePoints(loss)).toBe(6);
    expect(incomePoints(profit)).toBe(10);
  });
});

describe('computeSustainability', () => {
  const ndvi = {
    available: true,
    meanNdvi: 0.7,
    trend: 0.05,
    observations: 20,
    sourceName: 'MODIS MOD13Q1 NDVI (ORNL DAAC)',
    retrievedAt: '2026-12-11T00:00:00.000Z',
  };

  it('all practices plus strong NDVI score 100', () => {
    const result = computeSustainability({
      practices: [
        'organic_manure',
        'crop_rotation',
        'reduced_tillage',
        'tree_planting',
        'cover_crops',
        'integrated_pest_management',
      ],
      ndvi,
    });
    expect(result.score).toBe(100);
    expect(result.maxScore).toBe(100);
    expect(result.band).toBe('strong');
  });

  it('missing NDVI omits those components instead of scoring zero', () => {
    const result = computeSustainability({
      practices: ['organic_manure', 'crop_rotation', 'tree_planting'],
      ndvi: { ...ndvi, available: false, meanNdvi: null, trend: null, observations: 0 },
    });
    expect(result.score).toBe(30);
    expect(result.maxScore).toBe(60);
    expect(result.components.map((c) => c.key)).toEqual(['practices']);
    expect(result.band).toBe('growing');
  });

  it('declining NDVI trend earns fewer trend points than a rising one', () => {
    const declining = computeSustainability({
      practices: [],
      ndvi: { ...ndvi, meanNdvi: 0.35, trend: -0.05 },
    });
    const byKey = Object.fromEntries(declining.components.map((c) => [c.key, c]));
    expect(byKey.ndviLevel.points).toBe(13); // 0.35/0.7*25 = 12.5 -> 13
    expect(byKey.ndviTrend.points).toBe(0);
    expect(declining.band).toBe('starting');
  });
});

describe('farm card routes', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.mocked(getNdviSummary).mockReset();
    vi.mocked(getNdviSummary).mockResolvedValue(ndviAvailable as never);
  });

  it('owner reads credit-readiness computed from own records', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(owner as never);
    vi.spyOn(Farm, 'findById').mockResolvedValue(makeFarm() as never);
    mockLedger(ledgerEntries);
    vi.spyOn(RiskSnapshot, 'countDocuments').mockResolvedValue(4 as never);

    const res = await request(app)
      .get(`/api/farms/${FARM_ID}/credit-readiness`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`);

    expect(res.status).toBe(200);
    expect(res.body.data.farmId).toBe(FARM_ID);
    expect(res.body.data.maxScore).toBe(100);
    expect(res.body.data.components).toHaveLength(5);
    const ledger = res.body.data.components.find(
      (c: { key: string }) => c.key === 'ledgerRecords',
    );
    expect(ledger.detail).toEqual({ entries: 3, months: 2 });
    const history = res.body.data.components.find(
      (c: { key: string }) => c.key === 'farmingHistory',
    );
    expect(history.detail).toEqual({ seasons: 2, crops: 2 });
    expect(res.body.data.score).toBe(
      res.body.data.components.reduce(
        (sum: number, c: { points: number }) => sum + c.points,
        0,
      ),
    );
  });

  it('credit-readiness follows ledger read access', async () => {
    vi.spyOn(Farm, 'findById').mockResolvedValue(makeFarm() as never);
    mockLedger(ledgerEntries);
    vi.spyOn(RiskSnapshot, 'countDocuments').mockResolvedValue(0 as never);

    const unauthenticated = await request(app).get(`/api/farms/${FARM_ID}/credit-readiness`);
    expect(unauthenticated.status).toBe(401);

    vi.spyOn(User, 'findById').mockResolvedValue(otherFarmer as never);
    const other = await request(app)
      .get(`/api/farms/${FARM_ID}/credit-readiness`)
      .set('Authorization', `Bearer ${tokenFor(otherFarmer)}`);
    expect(other.status).toBe(403);

    vi.spyOn(User, 'findById').mockResolvedValue(officerSameDistrict as never);
    const officer = await request(app)
      .get(`/api/farms/${FARM_ID}/credit-readiness`)
      .set('Authorization', `Bearer ${tokenFor(officerSameDistrict)}`);
    expect(officer.status).toBe(200);

    vi.spyOn(User, 'findById').mockResolvedValue(officerOtherDistrict as never);
    const officerFar = await request(app)
      .get(`/api/farms/${FARM_ID}/credit-readiness`)
      .set('Authorization', `Bearer ${tokenFor(officerOtherDistrict)}`);
    expect(officerFar.status).toBe(403);
  });

  it('owner reads sustainability from practices and NDVI summary', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(owner as never);
    vi.spyOn(Farm, 'findById').mockResolvedValue(makeFarm() as never);

    const res = await request(app)
      .get(`/api/farms/${FARM_ID}/sustainability`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`);

    expect(res.status).toBe(200);
    expect(res.body.data.practices).toEqual(['organic_manure', 'crop_rotation']);
    expect(res.body.data.maxScore).toBe(100);
    expect(res.body.data.ndvi.available).toBe(true);
    expect(res.body.data.ndvi.sourceName).toContain('MODIS');
    const practices = res.body.data.components.find(
      (c: { key: string }) => c.key === 'practices',
    );
    expect(practices.points).toBe(20);
  });

  it('sustainability stays honest when NDVI is unavailable', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(owner as never);
    vi.spyOn(Farm, 'findById').mockResolvedValue(makeFarm() as never);
    vi.mocked(getNdviSummary).mockResolvedValue({
      ...ndviAvailable,
      available: false,
      meanNdvi: null,
      trend: null,
      observations: [],
      composites: 0,
    } as never);

    const res = await request(app)
      .get(`/api/farms/${FARM_ID}/sustainability`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`);

    expect(res.status).toBe(200);
    expect(res.body.data.ndvi.available).toBe(false);
    expect(res.body.data.maxScore).toBe(60);
    expect(res.body.data.score).toBe(20);
  });

  it('only the owner can save practices; invalid practice is rejected', async () => {
    const farm = makeFarm();
    vi.spyOn(Farm, 'findById').mockResolvedValue(farm as never);

    vi.spyOn(User, 'findById').mockResolvedValue(owner as never);
    const saved = await request(app)
      .put(`/api/farms/${FARM_ID}/sustainability/practices`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`)
      .send({ practices: ['organic_manure', 'tree_planting', 'tree_planting'] });
    expect(saved.status).toBe(200);
    expect(saved.body.data.practices).toEqual(['organic_manure', 'tree_planting']);
    expect(farm.save).toHaveBeenCalled();

    const invalid = await request(app)
      .put(`/api/farms/${FARM_ID}/sustainability/practices`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`)
      .send({ practices: ['burning_stubble'] });
    expect(invalid.status).toBe(400);

    vi.spyOn(User, 'findById').mockResolvedValue(otherFarmer as never);
    const other = await request(app)
      .put(`/api/farms/${FARM_ID}/sustainability/practices`)
      .set('Authorization', `Bearer ${tokenFor(otherFarmer)}`)
      .send({ practices: [] });
    expect(other.status).toBe(403);

    vi.spyOn(User, 'findById').mockResolvedValue(officerSameDistrict as never);
    const officer = await request(app)
      .put(`/api/farms/${FARM_ID}/sustainability/practices`)
      .set('Authorization', `Bearer ${tokenFor(officerSameDistrict)}`)
      .send({ practices: [] });
    expect(officer.status).toBe(403);
  });

  it('soil test lab/source note round-trips through farm update', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(owner as never);
    const farm: Record<string, unknown> = {
      id: FARM_ID,
      owner: OWNER_ID,
      save: vi.fn().mockResolvedValue(true),
      toJSON() {
        return { id: FARM_ID, soilTest: farm.soilTest };
      },
    };
    vi.spyOn(Farm, 'findById').mockResolvedValue(farm as never);

    const res = await request(app)
      .patch(`/api/farms/${FARM_ID}`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`)
      .send({
        soilTest: {
          ph: 6.4,
          organicMatterPercent: 1.8,
          nitrogenPpm: 42,
          phosphorusPpm: 18,
          potassiumPpm: 95,
          testedAt: '2026-11-20',
          sourceNote: 'Upazila soil testing lab, Bogura',
        },
      });

    expect(res.status).toBe(200);
    expect(res.body.data.soilTest).toMatchObject({
      ph: 6.4,
      sourceNote: 'Upazila soil testing lab, Bogura',
    });
  });
});
