import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { CROP_CATALOG } from '../src/data/crops.js';
import { getCropPestProfile, listPestProfileCrops } from '../src/data/pestRisks.js';

describe('pest-risk awareness dataset (Round 2, Phase B2 — point 9)', () => {
  it('covers every crop in the app catalog', () => {
    for (const crop of CROP_CATALOG) {
      const profile = getCropPestProfile(crop.key);
      expect(profile, `missing pest profile for ${crop.key}`).toBeDefined();
      expect(profile!.pests.length).toBeGreaterThanOrEqual(3);
      expect(profile!.weatherRisks.map((r) => r.type).sort()).toEqual(
        ['cold_wave', 'drought', 'heat', 'heavy_rain'],
      );
    }
  });

  it('every pest entry carries bilingual names, windows and notes — and no doses', () => {
    for (const key of listPestProfileCrops()) {
      const profile = getCropPestProfile(key)!;
      for (const pest of profile.pests) {
        expect(pest.name.length).toBeGreaterThan(0);
        expect(pest.nameBn.length).toBeGreaterThan(0);
        expect(pest.window.length).toBeGreaterThan(0);
        expect(pest.windowBn.length).toBeGreaterThan(0);
        expect(pest.note.length).toBeGreaterThan(0);
        expect(pest.noteBn.length).toBeGreaterThan(0);
        // Awareness only: no chemical names or application doses.
        expect(`${pest.name} ${pest.note}`).not.toMatch(/\b\d+\s?(ml|gm|kg)\s?\/\s?(l|ha|acre)\b/i);
      }
      for (const risk of profile.weatherRisks) {
        expect(risk.note.length).toBeGreaterThan(0);
        expect(risk.noteBn.length).toBeGreaterThan(0);
      }
    }
  });
});

describe('GET /api/pests', () => {
  it('returns pests with attack windows for a known crop', async () => {
    const res = await request(app).get('/api/pests?crop=rice');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.crop).toBe('rice');
    expect(res.body.data.cropName).toBe('Rice');
    expect(res.body.data.cropNameBn).toBe('ধান');
    const names = res.body.data.pests.map((p: { name: string }) => p.name);
    expect(names).toContain('Stem borer');
    expect(names).toContain('Brown planthopper');
    for (const pest of res.body.data.pests) {
      expect(typeof pest.window).toBe('string');
      expect(pest.window.length).toBeGreaterThan(0);
      expect(typeof pest.nameBn).toBe('string');
    }
    expect(res.body.data.weatherRisks).toHaveLength(4);
  });

  it('resolves crop names and aliases, not only keys', async () => {
    const byName = await request(app).get('/api/pests?crop=Potato');
    expect(byName.status).toBe(200);
    expect(byName.body.data.crop).toBe('potato');
    expect(byName.body.data.pests.map((p: { name: string }) => p.name)).toContain('Late blight');
  });

  it('handles an unknown crop with a 404 and no invented data', async () => {
    const res = await request(app).get('/api/pests?crop=dragonfruit');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it('rejects a missing crop parameter', async () => {
    const res = await request(app).get('/api/pests');
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });
});
