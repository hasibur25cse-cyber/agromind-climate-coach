import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';

describe('GET /api/health', () => {
  it('returns health status with uptime and database status', async () => {
    const res = await request(app).get('/api/health');

    expect([200, 503]).toContain(res.status);
    expect(res.body).toHaveProperty('status');
    expect(res.body).toHaveProperty('timestamp');
    expect(res.body).toHaveProperty('database');
    expect(res.body.database).toHaveProperty('ready');
    expect(res.body).toHaveProperty('uptimeSeconds');
  });
});

describe('GET /api/geo/districts', () => {
it('returns verified administrative districts with data source citation', async () => {
    const res = await request(app).get('/api/geo/districts');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.source).toContain('Open Admin Data');
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);

    const first = res.body.data[0];
    expect(first).toHaveProperty('division');
    expect(first).toHaveProperty('district');
    expect(first).toHaveProperty('districtBn');
    expect(first).toHaveProperty('coordinates');
    expect(first).toHaveProperty('upazilas');
  });

  it('filters districts by division query', async () => {
    const res = await request(app).get('/api/geo/districts?division=Rajshahi');

    expect(res.status).toBe(200);
    expect(res.body.data.every((d: any) => d.division.toLowerCase() === 'rajshahi')).toBe(true);
  });
});
