import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { CROP_YIELDS, getCropYield } from '../src/data/yieldData.js';

describe('yield estimator data (BBS Yearbook 2025, Table 2.1.1, 2024-25)', () => {
  it('carries the verified per-acre figures', () => {
    const byKey = Object.fromEntries(
      CROP_YIELDS.map((c) => [c.cropKey, c.variants.map((v) => v.kgPerAcre)]),
    );
    expect(byKey.rice).toEqual([1765, 1191, 1178]); // boro, aman, aus (milled)
    expect(byKey.wheat).toEqual([1502]);
    expect(byKey.maize).toEqual([4130.88]);
    expect(byKey.lentil).toEqual([562]);
    expect(byKey.mungbean).toEqual([444]);
    expect(byKey.potato).toEqual([9470]);
    expect(byKey.onion).toEqual([6015]);
    expect(byKey.mustard).toEqual([572]);
    expect(byKey.jute).toEqual([946.9]); // 5.22 bale × 181.4369 kg
    expect(byKey.brinjal).toEqual([5559]); // (497k+259k)t / (86k+50k)acre
    expect(byKey.chilli).toEqual([3021]);
    expect(byKey.tomato).toEqual([7000]);
  });

  it('has no paddy figure (BBS rice yield is milled rice — never converted)', () => {
    expect(getCropYield('paddy')).toBeNull();
  });

  it('serves rice variants with source and no income price', async () => {
    const res = await request(app).get('/api/yield/rice');
    expect(res.status).toBe(200);
    expect(res.body.data.available).toBe(true);
    expect(res.body.data.variants).toHaveLength(3);
    expect(res.body.data.sourceYear).toBe('2024-25');
    expect(res.body.source).toContain('BBS');
    // Milled-rice yield × retail rice price would mislead (farmer sells paddy).
    expect(res.body.data.incomePrice).toBeNull();
  });

  it('serves a dated board income price only where a verified price exists', async () => {
    const potato = await request(app).get('/api/yield/potato');
    expect(potato.status).toBe(200);
    expect(potato.body.data.incomePrice).not.toBeNull();
    expect(potato.body.data.incomePrice.unit).toBe('kg');
    expect(potato.body.data.incomePrice.priceDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const wheat = await request(app).get('/api/yield/wheat');
    expect(wheat.body.data.available).toBe(true);
    expect(wheat.body.data.incomePrice).toBeNull(); // no board price — never invented
  });

  it('reports paddy as unavailable and unknown crops as 404', async () => {
    const paddy = await request(app).get('/api/yield/paddy');
    expect(paddy.status).toBe(200);
    expect(paddy.body.data.available).toBe(false);
    expect(paddy.body.data.variants).toEqual([]);

    const unknown = await request(app).get('/api/yield/not-a-crop');
    expect(unknown.status).toBe(404);
  });
});
