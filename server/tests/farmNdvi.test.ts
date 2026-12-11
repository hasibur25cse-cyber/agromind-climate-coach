import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import { env } from '../src/config/env.js';
import { getNdviSummary } from '../src/services/modisNdvi.js';

// The MODIS service is mocked: these tests cover the endpoint's shape and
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
    location: { type: 'Point', coordinates: [89.37, 24.85] }, // [lng, lat]
    locationSource: 'gps',
    toJSON: () => ({ id: FARM_ID }),
    ...overrides,
  };
}

const availableSummary = {
  available: true,
  composites: 3,
  meanNdvi: 0.5,
  trend: 0.01,
  startDate: '2026-10-01',
  endDate: '2026-11-15',
  observations: [
    { date: '2026-10-01', ndvi: 0.42 },
    { date: '2026-10-17', ndvi: 0.51 },
    { date: '2026-11-15', ndvi: 0.57 },
  ],
  sourceName: 'MODIS MOD13Q1 NDVI (ORNL DAAC)',
  sourceUrl: 'https://modis.ornl.gov/rst/api/v1/MOD13Q1/subset?example',
  retrievedAt: new Date('2026-12-11T00:00:00.000Z'),
};

describe('GET /api/farms/:id/ndvi', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.mocked(getNdviSummary).mockReset();
    vi.mocked(getNdviSummary).mockResolvedValue(availableSummary as never);
  });

  it('returns the NDVI series with source and retrievedAt for the farm owner', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(owner as never);
    vi.spyOn(Farm, 'findById').mockResolvedValue(makeFarm() as never);

    const res = await request(app)
      .get(`/api/farms/${FARM_ID}/ndvi`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.available).toBe(true);
    expect(res.body.data.reason).toBeNull();
    expect(res.body.data.farmId).toBe(FARM_ID);
    expect(res.body.data.observations).toEqual(availableSummary.observations);
    expect(res.body.data.composites).toBe(3);
    expect(res.body.data.meanNdvi).toBe(0.5);
    expect(res.body.data.startDate).toBe('2026-10-01');
    expect(res.body.data.endDate).toBe('2026-11-15');
    expect(res.body.data.sourceName).toContain('MODIS');
    expect(res.body.data.sourceUrl).toContain('modis.ornl.gov');
    expect(res.body.data.retrievedAt).toBe('2026-12-11T00:00:00.000Z');
    expect(res.body.data.locationSource).toBe('gps');
    // Farm coordinates are stored [lng, lat]; the service and response
    // must use latitude/longitude in the right order.
    expect(res.body.data.coordinates).toEqual({ latitude: 24.85, longitude: 89.37 });
    expect(getNdviSummary).toHaveBeenCalledWith(24.85, 89.37, { years: 1 });
  });

  it('rejects unauthenticated requests', async () => {
    const res = await request(app).get(`/api/farms/${FARM_ID}/ndvi`);
    expect(res.status).toBe(401);
    expect(getNdviSummary).not.toHaveBeenCalled();
  });

  it('forbids another farmer from reading the series', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(otherFarmer as never);
    vi.spyOn(Farm, 'findById').mockResolvedValue(makeFarm() as never);

    const res = await request(app)
      .get(`/api/farms/${FARM_ID}/ndvi`)
      .set('Authorization', `Bearer ${tokenFor(otherFarmer)}`);

    expect(res.status).toBe(403);
    expect(getNdviSummary).not.toHaveBeenCalled();
  });

  it('allows an officer from the farm district, forbids other districts', async () => {
    vi.spyOn(Farm, 'findById').mockResolvedValue(makeFarm() as never);

    vi.spyOn(User, 'findById').mockResolvedValue(officerSameDistrict as never);
    const allowed = await request(app)
      .get(`/api/farms/${FARM_ID}/ndvi`)
      .set('Authorization', `Bearer ${tokenFor(officerSameDistrict)}`);
    expect(allowed.status).toBe(200);
    expect(allowed.body.data.available).toBe(true);

    vi.spyOn(User, 'findById').mockResolvedValue(officerOtherDistrict as never);
    const forbidden = await request(app)
      .get(`/api/farms/${FARM_ID}/ndvi`)
      .set('Authorization', `Bearer ${tokenFor(officerOtherDistrict)}`);
    expect(forbidden.status).toBe(403);
  });

  it('returns 404 for a missing farm', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(owner as never);
    vi.spyOn(Farm, 'findById').mockResolvedValue(null as never);

    const res = await request(app)
      .get(`/api/farms/${FARM_ID}/ndvi`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`);

    expect(res.status).toBe(404);
    expect(getNdviSummary).not.toHaveBeenCalled();
  });

  it('returns an honest empty payload when the farm has no usable coordinates', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(owner as never);
    vi.spyOn(Farm, 'findById').mockResolvedValue(
      makeFarm({ location: { type: 'Point', coordinates: [0, 0] }, locationSource: 'district' }) as never,
    );

    const res = await request(app)
      .get(`/api/farms/${FARM_ID}/ndvi`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`);

    expect(res.status).toBe(200);
    expect(res.body.data.available).toBe(false);
    expect(res.body.data.reason).toBe('no_coordinates');
    expect(res.body.data.observations).toEqual([]);
    expect(res.body.data.coordinates).toBeNull();
    expect(res.body.data.sourceName).toContain('MODIS');
    expect(getNdviSummary).not.toHaveBeenCalled();
  });

  it('returns available:false (no fabricated points) when MODIS is unavailable', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(owner as never);
    vi.spyOn(Farm, 'findById').mockResolvedValue(makeFarm() as never);
    vi.mocked(getNdviSummary).mockResolvedValue({
      available: false,
      composites: 0,
      meanNdvi: null,
      trend: null,
      observations: [],
      sourceName: 'MODIS MOD13Q1 NDVI (ORNL DAAC)',
      sourceUrl: 'https://modis.ornl.gov/rst/api/v1/MOD13Q1/dates?example',
      retrievedAt: new Date('2026-12-11T00:00:00.000Z'),
    } as never);

    const res = await request(app)
      .get(`/api/farms/${FARM_ID}/ndvi`)
      .set('Authorization', `Bearer ${tokenFor(owner)}`);

    expect(res.status).toBe(200);
    expect(res.body.data.available).toBe(false);
    expect(res.body.data.reason).toBe('upstream_unavailable');
    expect(res.body.data.observations).toEqual([]);
    expect(res.body.data.meanNdvi).toBeNull();
  });
});
