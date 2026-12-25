import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

// Farm anomalies must never hit live MODIS/NASA in tests: both upstreams
// are mocked with controlled real-shaped payloads.
vi.mock('../src/services/modisNdvi.js', () => ({
  getNdviSummary: vi.fn(async () => ({
    available: true,
    composites: 3,
    meanNdvi: 0.5,
    trend: null,
    observations: [
      { date: '2026-11-01', ndvi: 0.5 },
      { date: '2026-11-17', ndvi: 0.52 },
      { date: '2026-12-03', ndvi: 0.51 },
    ],
    sourceName: 'MODIS MOD13Q1 NDVI (ORNL DAAC)',
    sourceUrl: 'https://modis.ornl.gov',
    retrievedAt: new Date(),
  })),
}));
vi.mock('../src/services/nasaPower.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/services/nasaPower.js')>();
  return {
    ...original,
    getWeatherRange: vi.fn(async () => {
      throw new Error('upstream unavailable in test');
    }),
  };
});

import { app } from '../src/app.js';
import { env } from '../src/config/env.js';
import { User } from '../src/models/User.js';
import { Farm } from '../src/models/Farm.js';
import {
  detectNdviAnomalies,
  forecastPrices,
  riskTrajectory,
  segmentFarms,
  weatherDeviation,
  type FarmFeatures,
} from '../src/services/insights.js';

describe('price forecasting (Holt, honest sparsity)', () => {
  it('single seeded point -> insufficient_history with NO invented points', () => {
    const result = forecastPrices([{ date: '2026-11-25', value: 57.5 }]);
    expect(result.status).toBe('insufficient_history');
    expect(result.isEstimate).toBe(true);
    expect(result.method).toBe('holt_linear_trend');
    expect(result.dataPoints).toBe(1);
    expect(result.points).toEqual([]);
  });

  it('two points, or three points spanning <14 days, are still insufficient', () => {
    expect(
      forecastPrices([
        { date: '2026-11-01', value: 50 },
        { date: '2026-12-01', value: 55 },
      ]).status,
    ).toBe('insufficient_history');
    expect(
      forecastPrices([
        { date: '2026-11-01', value: 50 },
        { date: '2026-11-05', value: 52 },
        { date: '2026-11-09', value: 54 },
      ]).status,
    ).toBe('insufficient_history');
  });

  it('forecasts a rising weekly series with widening interval', () => {
    const weekly = Array.from({ length: 10 }, (_, i) => ({
      date: new Date(Date.UTC(2026, 8, 7 + i * 7)).toISOString().slice(0, 10),
      value: 50 + i * 2 + (i % 2 === 0 ? 0.5 : -0.5),
    }));
    const result = forecastPrices(weekly);
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.dataPoints).toBe(10);
    expect(result.confidence).toBe('medium');
    expect(result.points).toHaveLength(4);
    expect(result.points[0].estimate).toBeGreaterThan(66);
    const widths = result.points.map((p) => p.upper - p.lower);
    for (let i = 1; i < widths.length; i += 1) {
      expect(widths[i]).toBeGreaterThan(widths[i - 1]);
    }
    for (const point of result.points) {
      expect(point.lower).toBeLessThan(point.estimate);
      expect(point.upper).toBeGreaterThan(point.estimate);
      expect(point.lower).toBeGreaterThanOrEqual(0);
    }
  });

  it('sparse (3-point) interval is wider than dense (12-point) for same noise', () => {
    const make = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        date: new Date(Date.UTC(2026, 8, 7 + i * 7)).toISOString().slice(0, 10),
        value: 50 + (i % 2 === 0 ? 3 : -3),
      }));
    const sparse = forecastPrices(make(3));
    const dense = forecastPrices(make(12));
    expect(sparse.status).toBe('ok');
    expect(dense.status).toBe('ok');
    if (sparse.status !== 'ok' || dense.status !== 'ok') return;
    expect(sparse.confidence).toBe('low');
    expect(sparse.points[0].upper - sparse.points[0].lower).toBeGreaterThan(
      dense.points[0].upper - dense.points[0].lower,
    );
  });
});

describe('risk trajectory', () => {
  it('maps forecast values to levels and keeps nulls unknown', () => {
    const result = riskTrajectory([
      { date: '2026-12-14', precipMm: 60, precipProb: 90, tempMax: 38, tempMin: 24, windMax: 20, windGustMax: 32 },
      { date: '2026-12-15', precipMm: null, precipProb: null, tempMax: null, tempMin: null, windMax: null, windGustMax: null },
      { date: '2026-12-16', precipMm: 0, precipProb: 0, tempMax: 28, tempMin: 18, windMax: 5, windGustMax: 9 },
    ]);
    expect(result.isEstimate).toBe(true);
    expect(result.days[0].overall).toBe('high');
    expect(result.days[0].heavyRain).toBe('high');
    expect(result.days[1].overall).toBe('unknown');
    expect(result.days[2].overall).toBe('low');
  });
});

describe('NDVI anomaly detection (median/MAD)', () => {
  it('too few observations -> honest insufficient state, no flags', () => {
    const result = detectNdviAnomalies([
      { date: '2026-11-01', ndvi: 0.5 },
      { date: '2026-11-17', ndvi: 0.1 },
    ]);
    expect(result.status).toBe('insufficient_observations');
    expect(result.anomalies).toEqual([]);
  });

  it('flags a sharp drop against the farm own median', () => {
    const obs = [0.6, 0.62, 0.61, 0.63, 0.6, 0.62, 0.61, 0.25].map((ndvi, i) => ({
      date: `2026-0${i + 1}-01`,
      ndvi,
    }));
    const result = detectNdviAnomalies(obs);
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.anomalies).toHaveLength(1);
    expect(result.anomalies[0].direction).toBe('below_typical');
    expect(Math.abs(result.anomalies[0].modifiedZ ?? 0)).toBeGreaterThan(3.5);
  });

  it('stable series flags nothing', () => {
    const obs = [0.6, 0.61, 0.59, 0.6, 0.62, 0.6, 0.61].map((ndvi, i) => ({
      date: `2026-0${i + 1}-01`,
      ndvi,
    }));
    const result = detectNdviAnomalies(obs);
    expect(result.status).toBe('ok');
    if (result.status === 'ok') expect(result.anomalies).toEqual([]);
  });
});

describe('weather deviation vs climatology', () => {
  it('flags a hot recent window; insufficient data returns null', () => {
    const baseline = Array.from({ length: 42 }, (_, i) => 30 + (i % 5) - 2);
    const recent = Array.from({ length: 14 }, () => 36);
    const result = weatherDeviation('tempMax', recent, baseline);
    expect(result?.flagged).toBe(true);
    expect(result?.zScore).toBeGreaterThan(1.5);
    expect(weatherDeviation('tempMax', [36, 36], baseline)).toBeNull();
    expect(weatherDeviation('precip', recent, [1, 2, 3])).toBeNull();
  });
});

describe('k-means segmentation', () => {
  const farms: FarmFeatures[] = [
    ...Array.from({ length: 10 }, () => ({
      district: 'Dhaka', crop: 'Boro rice', riskRank: 3, sizeInDecimal: 30, cropCount: 1,
    })),
    ...Array.from({ length: 10 }, () => ({
      district: 'Khulna', crop: 'Potato', riskRank: 1, sizeInDecimal: 600, cropCount: 4,
    })),
  ];

  it('separates two distinct farm groups deterministically', () => {
    const first = segmentFarms(farms);
    const second = segmentFarms(farms);
    expect(first.status).toBe('ok');
    expect(first).toEqual(second);
    if (first.status !== 'ok') return;
    expect(first.method).toBe('k_means');
    expect(first.segments.reduce((s, seg) => s + seg.farmCount, 0)).toBe(20);
    const riskAvgs = first.segments.map((s) => s.avgRiskRank).sort();
    expect(riskAvgs[0]).toBeLessThan(1.5);
    expect(riskAvgs[riskAvgs.length - 1]).toBeGreaterThan(2.5);
    expect(first.byDistrict).toContainEqual({ district: 'Dhaka', count: 10 });
    expect(first.byRiskLevel.high).toBe(10);
  });

  it('few farms -> insufficient state but honest counts still returned', () => {
    const result = segmentFarms(farms.slice(0, 3));
    expect(result.status).toBe('insufficient_farms');
    expect(result.segments).toEqual([]);
    expect(result.byDistrict).toEqual([{ district: 'Dhaka', count: 3 }]);
  });
});

describe('insights endpoints', () => {
  let mongoServer: MongoMemoryServer;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  }, 300000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
    }
  });

  it('GET /api/market/crops/rice/forecast is honest about the 2-point history', async () => {
    const res = await request(app).get('/api/market/crops/rice/forecast');
    expect(res.status).toBe(200);
    expect(res.body.data.isEstimate).toBe(true);
    expect(res.body.data.forecast.status).toBe('insufficient_history');
    expect(res.body.data.forecast.dataPoints).toBe(2);
    expect(res.body.data.forecast.points).toEqual([]);
    expect(res.body.data.history).toHaveLength(2);
    expect(res.body.data.history[0].source).toContain('DAM');
  });

  it('GET /api/market/crops/unknown/forecast -> 404', async () => {
    const res = await request(app).get('/api/market/crops/not-a-crop/forecast');
    expect(res.status).toBe(404);
  });

  it('GET /api/yield lists verified BBS figures only', async () => {
    const res = await request(app).get('/api/yield');
    expect(res.status).toBe(200);
    expect(res.body.source).toContain('BBS');
    expect(res.body.data.crops.length).toBeGreaterThanOrEqual(10);
    for (const crop of res.body.data.crops) {
      for (const variant of crop.variants) {
        expect(variant.kgPerAcre).toBeGreaterThan(0);
      }
    }
  });

  it('GET /api/officer/segments requires officer/admin and exposes no personal data', async () => {
    const farmer = await User.create({
      name: 'Farmer One', email: 'f1@example.com', passwordHash: 'x', role: 'farmer',
      language: 'en', district: 'Dhaka',
      consent: { dataProcessing: true, acceptedAt: new Date() },
    });
    const officer = await User.create({
      name: 'Officer One', email: 'o1@example.com', passwordHash: 'x', role: 'officer',
      language: 'en', district: 'Dhaka', officerApproved: true,
      consent: { dataProcessing: true, acceptedAt: new Date() },
    });
    for (let i = 0; i < 10; i += 1) {
      await Farm.create({
        owner: farmer._id, name: `Farm ${i}`,
        location: { type: 'Point', coordinates: [90.4, 23.8] },
        district: 'Dhaka', upazila: 'Savar',
        crop: { name: i % 2 ? 'Potato' : 'Boro rice', stage: 'vegetative' },
        sizeInDecimal: 40 + i * 60,
      });
    }
    const token = (u: { _id: unknown; role: string; email: string }) =>
      jwt.sign({ userId: String(u._id), role: u.role, email: u.email }, env.JWT_SECRET);

    const forbidden = await request(app)
      .get('/api/officer/segments')
      .set('Authorization', `Bearer ${token(farmer)}`);
    expect(forbidden.status).toBe(403);

    const res = await request(app)
      .get('/api/officer/segments')
      .set('Authorization', `Bearer ${token(officer)}`);
    expect(res.status).toBe(200);
    expect(res.body.data.method).toBe('k_means');
    expect(res.body.data.farmCount).toBe(10);
    expect(JSON.stringify(res.body)).not.toContain('Farmer One');
    expect(JSON.stringify(res.body)).not.toContain('f1@example.com');
  });

  it('GET /api/farms/:id/anomalies reports insufficient NDVI + unavailable weather honestly', async () => {
    const farmer = await User.create({
      name: 'Farmer Two', email: 'f2@example.com', passwordHash: 'x', role: 'farmer',
      language: 'en', district: 'Dhaka',
      consent: { dataProcessing: true, acceptedAt: new Date() },
    });
    const farm = await Farm.create({
      owner: farmer._id, name: 'Anomaly Farm',
      location: { type: 'Point', coordinates: [90.4, 23.8] },
      district: 'Dhaka', upazila: 'Savar',
      crop: { name: 'Boro rice', stage: 'vegetative' },
    });
    const token = jwt.sign(
      { userId: String(farmer._id), role: farmer.role, email: farmer.email },
      env.JWT_SECRET,
    );
    const res = await request(app)
      .get(`/api/farms/${farm._id}/anomalies`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.ndvi.status).toBe('insufficient_observations');
    expect(res.body.data.ndvi.anomalies).toEqual([]);
    expect(res.body.data.weather.status).toBe('unavailable');
  });
});
