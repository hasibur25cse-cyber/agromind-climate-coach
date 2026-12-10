import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import {
  MARKET_CROPS,
  estimateMarketPrice,
  getMarketCropDetail,
  listMarketCrops,
} from '../src/data/marketData.js';

const UNPRICED_KEYS = ['paddy', 'wheat', 'maize', 'mustard', 'jute', 'tomato'];

describe('crop market data (Round 2, Phase B1 — plan point 1)', () => {
  it('lists crops with image slugs and demand labels', () => {
    const crops = listMarketCrops();
    expect(crops.length).toBeGreaterThanOrEqual(13);
    const keys = crops.map((crop) => crop.key);
    for (const key of [
      'rice', 'paddy', 'wheat', 'maize', 'lentil', 'mungbean', 'potato',
      'onion', 'mustard', 'jute', 'brinjal', 'chilli', 'tomato',
    ]) {
      expect(keys).toContain(key);
    }
    for (const crop of crops) {
      expect(['high', 'moderate', 'low', 'seasonal']).toContain(crop.demandNow.level);
      expect(crop.demandNow.note.en.length).toBeGreaterThan(0);
      expect(crop.demandNow.note.bn.length).toBeGreaterThan(0);
    }
  });

  it('stamps every served price with source, date, unit and market level', () => {
    for (const crop of MARKET_CROPS) {
      for (const entry of [...crop.priceEntries, ...crop.relatedEntries]) {
        expect(entry.source.length, `${crop.key}/${entry.item}`).toBeGreaterThan(0);
        expect(entry.sourceUrl, `${crop.key}/${entry.item}`).toMatch(/^https?:\/\//);
        expect(entry.priceDate, `${crop.key}/${entry.item}`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(entry.unit.length, `${crop.key}/${entry.item}`).toBeGreaterThan(0);
        expect(['retail', 'wholesale']).toContain(entry.marketLevel);
        expect(entry.priceLow).toBeGreaterThan(0);
        expect(entry.priceHigh).toBeGreaterThanOrEqual(entry.priceLow);
        expect(entry.currency).toBe('BDT');
      }
    }
  });

  it('never invents a price for crops absent from the boards', () => {
    const crops = listMarketCrops();
    for (const key of UNPRICED_KEYS) {
      const summary = crops.find((crop) => crop.key === key);
      expect(summary, key).toBeDefined();
      // null — not 0, not a number, not undefined
      expect(summary!.latestPrice).toBeNull();
      const detail = getMarketCropDetail(key);
      expect(detail!.latestPrice).toBeNull();
      expect(detail!.priceEntries).toEqual([]);
      expect(detail!.estimate).toBeNull();
    }
  });

  it('keeps processed forms (atta, mustard oil) out of the headline price', () => {
    const wheat = getMarketCropDetail('wheat')!;
    expect(wheat.latestPrice).toBeNull();
    expect(wheat.relatedEntries.length).toBeGreaterThan(0);
    expect(wheat.relatedEntries.every((entry) => entry.item.toLowerCase().includes('atta'))).toBe(true);

    const mustard = getMarketCropDetail('mustard')!;
    expect(mustard.latestPrice).toBeNull();
    expect(mustard.relatedEntries.length).toBeGreaterThan(0);
    expect(mustard.relatedEntries.every((entry) => entry.unit === 'litre')).toBe(true);
  });

  it('excludes the flagged green-chilli ticker outlier from served entries', () => {
    const chilli = getMarketCropDetail('chilli')!;
    const all = [...chilli.priceEntries, ...chilli.relatedEntries];
    expect(all.some((entry) => entry.priceLow === 218 && entry.priceHigh === 237)).toBe(false);
    // …and the exclusion is disclosed, not silent
    expect(chilli.excludedEntriesNote).not.toBeNull();
    expect(chilli.excludedEntriesNote!.en).toContain('218');
  });

  it('flags every estimate as an estimate with method and confidence', () => {
    for (const crop of MARKET_CROPS) {
      const estimate = estimateMarketPrice(crop);
      if (!estimate) continue;
      expect(estimate.isEstimate).toBe(true);
      expect(estimate.methodNote).toContain('NOT a measured forecast');
      expect(['low', 'medium']).toContain(estimate.confidence);
      expect(estimate.horizons.map((h) => h.monthsAhead)).toEqual([2, 3]);
      for (const horizon of estimate.horizons) {
        // bands are rounded to sensible Tk 5 steps — no fake precision
        expect(horizon.low % 5).toBe(0);
        expect(horizon.high % 5).toBe(0);
        expect(horizon.high).toBeGreaterThanOrEqual(horizon.low);
        expect(horizon.low).toBeGreaterThan(0);
      }
      // base price is the stamped headline board entry
      expect(estimate.basePrice.priceDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(estimate.basePrice.source.length).toBeGreaterThan(0);
    }
    // rice follows the post-Aman-harvest firming direction (BBS pattern)
    const rice = estimateMarketPrice(MARKET_CROPS.find((crop) => crop.key === 'rice')!)!;
    expect(rice.horizons[0].direction).toBe('up');
    // potato softens into the Jan–Feb harvest: the band's low end and
    // midpoint fall below the current 22–30 range (the top of the band may
    // still cross it — the wholesale–retail spread widening is symmetric
    // uncertainty, disclosed in the method note)
    const potato = estimateMarketPrice(MARKET_CROPS.find((crop) => crop.key === 'potato')!)!;
    expect(potato.horizons[0].direction).toBe('down');
    expect(potato.horizons[0].low).toBeLessThan(22);
    expect((potato.horizons[0].low + potato.horizons[0].high) / 2).toBeLessThanOrEqual((22 + 30) / 2);
  });

  it('serves cost anchors only where an official one exists', () => {
    const paddy = getMarketCropDetail('paddy')!;
    expect(paddy.costAnchor.available).toBe(true);
    expect(paddy.costAnchor.anchors.length).toBeGreaterThanOrEqual(4);
    expect(paddy.costAnchor.indicativeMargin).not.toBeNull();
    expect(paddy.costAnchor.indicativeMargin!.yearLabel).toBe('2020');

    const onion = getMarketCropDetail('onion')!;
    expect(onion.costAnchor.available).toBe(false);
    expect(onion.costAnchor.indicativeMargin).toBeNull();
  });

  it('attaches EPB export groups only where the data supports them', () => {
    expect(getMarketCropDetail('jute')!.exportInfo.group).toBe('jute');
    expect(getMarketCropDetail('jute')!.exportInfo.groupValueUSD).toBe(820_000_000);
    expect(getMarketCropDetail('mustard')!.exportInfo.group).toBe('oilseeds');
    expect(getMarketCropDetail('brinjal')!.exportInfo.group).toBe('vegetables');
    expect(getMarketCropDetail('rice')!.exportInfo.group).toBeNull();
    expect(getMarketCropDetail('rice')!.exportInfo.totalAgriculturalUSD).toBe(988_620_000);
  });

  it('gives every crop an honest, bilingual import-needs note (plan point 1)', () => {
    for (const crop of MARKET_CROPS) {
      const detail = getMarketCropDetail(crop.key)!;
      expect(['high', 'partial', 'low', 'none'], crop.key).toContain(detail.importInfo.level);
      expect(detail.importInfo.note.en.length, crop.key).toBeGreaterThan(0);
      expect(detail.importInfo.note.bn.length, crop.key).toBeGreaterThan(0);
      expect(detail.importInfo.source.length, crop.key).toBeGreaterThan(0);
    }
    // Spot-check the well-established trade patterns.
    expect(getMarketCropDetail('wheat')!.importInfo.level).toBe('high');
    expect(getMarketCropDetail('lentil')!.importInfo.level).toBe('high');
    expect(getMarketCropDetail('potato')!.importInfo.level).toBe('none');
    expect(getMarketCropDetail('jute')!.importInfo.level).toBe('none');
    expect(getMarketCropDetail('onion')!.importInfo.level).toBe('partial');
  });
});

describe('GET /api/market routes', () => {
  it('GET /api/market/crops returns the stamped crop list', async () => {
    const res = await request(app).get('/api/market/crops');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.retrievedAt).toBe('2026-12-10');
    expect(Array.isArray(res.body.data.crops)).toBe(true);
    const rice = res.body.data.crops.find((crop: { key: string }) => crop.key === 'rice');
    expect(rice.latestPrice).not.toBeNull();
    expect(rice.latestPrice.source).toContain('DAM');
    expect(rice.latestPrice.priceDate).toBe('2026-11-25');
    expect(rice.latestPrice.unit).toBe('kg');
    expect(rice.latestPrice.marketLevel).toBe('retail');
    const paddy = res.body.data.crops.find((crop: { key: string }) => crop.key === 'paddy');
    expect(paddy.latestPrice).toBeNull();
  });

  it('GET /api/market/crops/:key returns detail with a flagged estimate', async () => {
    const res = await request(app).get('/api/market/crops/rice');
    expect(res.status).toBe(200);
    expect(res.body.data.key).toBe('rice');
    expect(res.body.data.priceEntries.length).toBeGreaterThanOrEqual(17);
    expect(res.body.data.estimate.isEstimate).toBe(true);
    expect(res.body.data.seasonality.basis).toContain('BBS');
  });

  it('GET /api/market/crops/:key returns 404 for an unknown crop', async () => {
    const res = await request(app).get('/api/market/crops/not-a-crop');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});
