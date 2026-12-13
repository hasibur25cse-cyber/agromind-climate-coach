import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import { BacktestRun } from '../src/models/BacktestRun.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { getWeatherChunked } from '../src/services/nasaPower.js';

vi.mock('../src/services/nasaPower.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/services/nasaPower.js')>();
  return {
    ...actual,
    getWeatherChunked: vi.fn(),
  };
});

const farmer = {
  id: '65f1a2b3c4d5e6f7a8b9c0d1',
  _id: '65f1a2b3c4d5e6f7a8b9c0d1',
  role: 'farmer',
  email: 'farmer@agromind.local',
  district: 'Dhaka',
};

const farm = {
  id: '65f1a2b3c4d5e6f7a8b9c0d2',
  _id: '65f1a2b3c4d5e6f7a8b9c0d2',
  owner: farmer.id,
  name: 'Early history farm',
  district: 'Dhaka',
  upazila: 'Savar',
  location: { type: 'Point', coordinates: [90.4, 23.8] },
  crop: { name: 'rice', stage: 'vegetative' },
};

const token = jwt.sign(
  { userId: farmer.id, role: farmer.role, email: farmer.email },
  env.JWT_SECRET,
);

function emptyWeather(startDate: string, endDate: string) {
  return {
    locationKey: '23.80,90.40',
    latitude: 23.8,
    longitude: 90.4,
    requestedStart: startDate,
    requestedEnd: endDate,
    days: [],
    missingDays: [],
    firstValidDate: null,
    lastValidDate: null,
    completeness: 0,
    source: 'NASA POWER',
    sourceUrl: 'https://power.larc.nasa.gov/api/temporal/daily/point',
    retrievedAt: new Date('2026-10-23T00:00:00Z'),
    cacheStatus: 'fresh',
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(User, 'findById').mockResolvedValue(farmer as never);
  vi.spyOn(Farm, 'findById').mockResolvedValue(farm as never);
  vi.spyOn(AuditLog, 'create').mockResolvedValue({} as never);
  vi.spyOn(BacktestRun, 'create').mockResolvedValue({
    id: '65f1a2b3c4d5e6f7a8b9c0d3',
    createdAt: new Date('2026-10-23T00:00:00Z'),
  } as never);
});

describe('Back-test NASA history boundary', () => {
  it('clamps the warm-up window to 1981-01-01 for an earliest-date back-test', async () => {
    vi.mocked(getWeatherChunked).mockResolvedValue(emptyWeather('1981-01-01', '1981-02-01') as never);

    const res = await request(app)
      .post(`/api/farms/${farm.id}/backtest`)
      .set('Authorization', `Bearer ${token}`)
      .send({ periodStart: '1981-01-01', periodEnd: '1981-02-01' });

    // Empty weather is now the honest no-data state (200), not a
    // fabricated saved run (fix 2026-12-13).
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('no_data');
    expect(res.body.data.runId).toBeNull();
    expect(res.body.data.alerts).toEqual([]);
    expect(BacktestRun.create).not.toHaveBeenCalled();
    expect(getWeatherChunked).toHaveBeenCalledWith(
      expect.objectContaining({
        startDate: '1981-01-01',
        endDate: '1981-02-01',
      }),
    );
  });
});

describe('Back-test empty state vs results', () => {
  it('returns positive no_data (not an error) when no complete weather day exists', async () => {
    vi.mocked(getWeatherChunked).mockResolvedValue(
      emptyWeather('2025-01-01', '2025-03-01') as never,
    );
    const res = await request(app)
      .post(`/api/farms/${farm.id}/backtest`)
      .set('Authorization', `Bearer ${token}`)
      .send({ periodStart: '2025-01-31', periodEnd: '2025-03-01' });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('no_data');
    expect(res.body.data.daysEvaluated).toBe(0);
  });
});

describe('Back-test fetched run shape (audit E)', () => {
  it('GET returns the same shape as POST (runId/farmId/alertsCount)', async () => {
    const runId = '65f1a2b3c4d5e6f7a8b9c0d3';
    vi.spyOn(BacktestRun, 'findOne').mockResolvedValue({
      id: runId,
      periodStart: '2025-01-01',
      periodEnd: '2025-02-01',
      alerts: [{ date: '2025-01-10', riskType: 'heat', level: 'high', ruleId: 'r1' }],
      dataSource: 'NASA POWER',
      dataSourceUrl: 'https://example.com',
      ruleVersion: 'v1',
      retrospective: true,
      daysEvaluated: 32,
      daysMissing: 0,
      createdAt: new Date('2025-02-02T00:00:00Z'),
    } as never);

    const res = await request(app)
      .get(`/api/farms/${farm.id}/backtest/${runId}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      status: 'ok',
      runId,
      farmId: farm.id,
      alertsCount: 1,
      daysEvaluated: 32,
    });
  });
});
