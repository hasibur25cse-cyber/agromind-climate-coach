import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import { RiskSnapshot } from '../src/models/RiskSnapshot.js';
import { toIsoDate } from '../src/services/nasaPower.js';

const adminUser = {
  id: '65f1a2b3c4d5e6f7a8b9c0d3',
  _id: '65f1a2b3c4d5e6f7a8b9c0d3',
  role: 'admin',
  email: 'admin@agromind.local',
  officerApproved: true,
};

const farm = {
  id: '65f1a2b3c4d5e6f7a8b9c0d1',
  _id: '65f1a2b3c4d5e6f7a8b9c0d1',
  owner: '65f1a2b3c4d5e6f7a8b9c0d5',
  name: 'Real farm',
  district: 'Dhaka',
  upazila: 'Savar',
  assignedOfficer: null,
  location: { coordinates: [90.4, 23.8] },
  crop: { name: 'rice', stage: 'flowering' },
};

function adminToken(): string {
  return jwt.sign({ userId: adminUser.id, role: adminUser.role, email: adminUser.email }, env.JWT_SECRET);
}

function authAdmin(): void {
  vi.spyOn(User, 'findById').mockResolvedValue(adminUser as any);
  vi.spyOn(Farm, 'findById').mockResolvedValue(farm as any);
}

describe('Risk API route validation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('requires both weather dates when only start is given', async () => {
    authAdmin();

    const res = await request(app)
      .get(`/api/farms/${farm.id}/weather?start=2024-01-01`)
      .set('Authorization', `Bearer ${adminToken()}`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_DATE_RANGE');
  });

  it('rejects weather ranges longer than 90 days', async () => {
    authAdmin();

    const res = await request(app)
      .get(`/api/farms/${farm.id}/weather?start=2024-01-01&end=2024-06-01`)
      .set('Authorization', `Bearer ${adminToken()}`);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('WEATHER_RANGE_TOO_LONG');
  });

  it('rejects back-test periods that are not retrospective', async () => {
    authAdmin();

    const res = await request(app)
      .post(`/api/farms/${farm.id}/backtest`)
      .set('Authorization', `Bearer ${adminToken()}`)
      .send({ periodStart: '2024-01-01', periodEnd: toIsoDate(new Date()) });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BACKTEST_NOT_RETROSPECTIVE');
  });

  it('rejects back-test periods longer than 366 days', async () => {
    authAdmin();

    const res = await request(app)
      .post(`/api/farms/${farm.id}/backtest`)
      .set('Authorization', `Bearer ${adminToken()}`)
      .send({ periodStart: '2023-01-01', periodEnd: '2024-06-01' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BACKTEST_RANGE_TOO_LONG');
  });
});

describe('Officer farm risk aggregation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('marks farms without a snapshot as unknown with no fabricated timestamp', async () => {
    vi.spyOn(User, 'findById').mockResolvedValue(adminUser as any);
    vi.spyOn(Farm, 'find').mockReturnValue({
      select: vi.fn().mockReturnValue({
        sort: vi.fn().mockReturnValue({
          limit: vi.fn().mockReturnValue({
            lean: vi.fn().mockResolvedValue([farm]),
          }),
        }),
      }),
    } as any);
    vi.spyOn(RiskSnapshot, 'aggregate').mockResolvedValue([]);

    const res = await request(app)
      .get('/api/officer/farm-risks?district=Dhaka')
      .set('Authorization', `Bearer ${adminToken()}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].highestRiskLevel).toBe('unknown');
    expect(res.body.data[0].levels.heat).toEqual({
      level: 'unknown',
      score: null,
      computedAt: null,
    });
  });
});
