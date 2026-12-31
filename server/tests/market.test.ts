import { describe, it, expect, afterEach } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import {
  __setRedisClientForTests,
  clearMemoryCache,
  type RedisLike,
} from '../src/services/cache.js';
import {
  MARKET_CROPS,
  estimateMarketPrice,
  getMarketCropDetail,
  listMarketCrops,
} from '../src/data/marketData.js';
import { MARKET_PRICE_HISTORY, getPriceHistory } from '../src/data/marketHistory.js';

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

  it('surfaces wholesale alongside retail, labelled, from the same DAM board (Issue 17)', () => {
    // Wholesale is in the DAM snapshot (Dhaka board, 2026-12-30)
    // but the summary/UI only ever showed the retail headline.
    const expectedWholesale: Record<string, [number, number]> = {
      rice: [46, 53],
      lentil: [78, 80],
      mungbean: [135, 150],
      potato: [12, 17],
      onion: [32, 50],
      brinjal: [50, 80],
      chilli: [50, 75],
    };
    for (const summary of listMarketCrops()) {
      const detail = getMarketCropDetail(summary.key)!;
      expect(detail.retailPrice, summary.key).toEqual(summary.retailPrice);
      expect(detail.wholesalePrice, summary.key).toEqual(summary.wholesalePrice);
      if (UNPRICED_KEYS.includes(summary.key)) {
        // Missing on DAM/TCB boards => null at BOTH levels, never invented.
        expect(summary.retailPrice, summary.key).toBeNull();
        expect(summary.wholesalePrice, summary.key).toBeNull();
        continue;
      }
      expect(summary.retailPrice, summary.key).not.toBeNull();
      expect(summary.retailPrice!.marketLevel).toBe('retail');
      expect(summary.retailPrice).toEqual(summary.latestPrice);
      expect(summary.wholesalePrice, summary.key).not.toBeNull();
      expect(summary.wholesalePrice!.marketLevel).toBe('wholesale');
      expect([summary.wholesalePrice!.low, summary.wholesalePrice!.high]).toEqual(
        expectedWholesale[summary.key],
      );
      // Same item, board, date and unit — levels are never mixed across sources.
      expect(summary.wholesalePrice!.item).toBe(summary.retailPrice!.item);
      expect(summary.wholesalePrice!.source).toBe(summary.retailPrice!.source);
      expect(summary.wholesalePrice!.source).toContain('DAM');
      expect(summary.wholesalePrice!.priceDate).toBe('2026-12-30');
      expect(summary.wholesalePrice!.unit).toBe(summary.retailPrice!.unit);
      expect(summary.wholesalePrice!.market).toBe('Dhaka');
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

  it('serves DAM board 2026-12-30 + TCB list 2026-12-30 with split rice rows (2026-12-31 refresh)', () => {
    const all = MARKET_CROPS.flatMap((crop) => [...crop.priceEntries, ...crop.relatedEntries]);
    expect(all).toHaveLength(44);
    const dam = all.filter((entry) => entry.source.includes('daily Dhaka price board'));
    expect(dam).toHaveLength(24);
    for (const entry of dam) {
      expect(entry.priceDate, entry.item).toBe('2026-12-30');
      expect(entry.retrievedAt, entry.item).toBe('2026-12-31');
    }
    const coarse = dam.find(
      (entry) => entry.item === 'Rice, coarse (Swarna)' && entry.marketLevel === 'retail',
    )!;
    expect([coarse.priceLow, coarse.priceHigh]).toEqual([45, 52]);
    // Split TCB rice rows are separate entries.
    const tcbRice = all.filter((e) => e.source.includes('TCB') && e.item.startsWith('Rice'));
    expect(tcbRice.map((e) => e.item)).toEqual(expect.arrayContaining(['Rice, medium (Paijam)','Rice, medium (Atash)','Rice, fine (Nazir)','Rice, fine (Miniket)']));
    // Ticker keeps its capture date; TCB entries carry the 2026-12-30 list date except brinjal/green chilli, absent from that list.
    for (const entry of all.filter((e) => e.source.includes('ticker'))) {
      expect(entry.priceDate, entry.item).toBe('2026-12-07');
    }
    for (const entry of all.filter((e) => e.source.includes('TCB'))) {
      expect(['2026-12-30', '2026-12-06'], entry.item).toContain(entry.priceDate);
    }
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

describe('market price history (seeded from the snapshot, grows weekly)', () => {
  it('seeds exactly the current headline entry for every priced crop', () => {
    for (const crop of MARKET_CROPS) {
      const headline = crop.priceEntries.find((entry) => entry.headline) ?? null;
      const history = getPriceHistory(crop.key);
      if (!headline) {
        // No published board price → no history, never an invented series.
        expect(history, crop.key).toEqual([]);
        expect(getMarketCropDetail(crop.key)!.priceHistory, crop.key).toEqual([]);
        continue;
      }
      expect(history.length, crop.key).toBeGreaterThanOrEqual(1);
      // The latest history point must match the snapshot headline stamps —
      // a weekly refresh that updates the snapshot without appending the
      // matching history point fails here instead of drifting silently.
      const latest = history[history.length - 1];
      expect(latest.item, crop.key).toBe(headline.item);
      expect(latest.itemBn, crop.key).toBe(headline.itemBn);
      expect(latest.low, crop.key).toBe(headline.priceLow);
      expect(latest.high, crop.key).toBe(headline.priceHigh);
      expect(latest.currency, crop.key).toBe(headline.currency);
      expect(latest.unit, crop.key).toBe(headline.unit);
      expect(latest.market, crop.key).toBe(headline.market);
      expect(latest.marketLevel, crop.key).toBe(headline.marketLevel);
      expect(latest.source, crop.key).toBe(headline.source);
      expect(latest.sourceUrl, crop.key).toBe(headline.sourceUrl);
      expect(latest.priceDate, crop.key).toBe(headline.priceDate);
      expect(latest.retrievedAt, crop.key).toBe(headline.retrievedAt);
      // Detail response carries the same points.
      expect(getMarketCropDetail(crop.key)!.priceHistory, crop.key).toEqual(history);
    }
  });

  it('stamps every history point and keeps points ordered, one per date', () => {
    const cropKeys = new Set(MARKET_CROPS.map((crop) => crop.key));
    for (const [key, points] of Object.entries(MARKET_PRICE_HISTORY)) {
      expect(cropKeys.has(key), `orphan history for ${key}`).toBe(true);
      const dates = points.map((point) => point.priceDate);
      expect(dates, key).toEqual([...dates].sort());
      expect(new Set(dates).size, key).toBe(dates.length);
      for (const point of points) {
        expect(point.source.length, `${key}/${point.priceDate}`).toBeGreaterThan(0);
        expect(point.sourceUrl, `${key}/${point.priceDate}`).toMatch(/^https?:\/\//);
        expect(point.priceDate, key).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(point.retrievedAt, key).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(point.unit.length, key).toBeGreaterThan(0);
        expect(['retail', 'wholesale'], key).toContain(point.marketLevel);
        expect(point.low, key).toBeGreaterThan(0);
        expect(point.high, key).toBeGreaterThanOrEqual(point.low);
        expect(point.currency, key).toBe('BDT');
      }
    }
    expect(getPriceHistory('not-a-crop')).toEqual([]);
  });
});

describe('GET /api/market routes', () => {
  it('GET /api/market/crops returns the stamped crop list', async () => {
    const res = await request(app).get('/api/market/crops');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.retrievedAt).toBe('2026-12-31');
    expect(Array.isArray(res.body.data.crops)).toBe(true);
    const rice = res.body.data.crops.find((crop: { key: string }) => crop.key === 'rice');
    expect(rice.latestPrice).not.toBeNull();
    expect(rice.latestPrice.source).toContain('DAM');
    expect(rice.latestPrice.priceDate).toBe('2026-12-30');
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
    // Price history is seeded from the stamped headline entry.
    expect(res.body.data.priceHistory).toHaveLength(4);
    expect(res.body.data.priceHistory[0].priceDate).toBe('2026-11-25');
    expect(res.body.data.priceHistory[1].priceDate).toBe('2026-12-24');
    expect(res.body.data.priceHistory[2].priceDate).toBe('2026-12-28');
    expect(res.body.data.priceHistory[3].priceDate).toBe('2026-12-30');
    expect(res.body.data.priceHistory[1].low).toBe(52);
    expect(res.body.data.priceHistory[1].high).toBe(60);
    expect(res.body.data.priceHistory[0].source).toContain('DAM');
  });

  it('GET /api/market/crops/:key serves empty price history for unpriced crops', async () => {
    const res = await request(app).get('/api/market/crops/paddy');
    expect(res.status).toBe(200);
    expect(res.body.data.priceHistory).toEqual([]);
  });

  it('GET /api/market/crops/:key returns 404 for an unknown crop', async () => {
    const res = await request(app).get('/api/market/crops/not-a-crop');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});

describe('market endpoints survive cache failure (2026-12-13 prod 500 regression)', () => {
  afterEach(() => {
    __setRedisClientForTests(undefined);
    clearMemoryCache();
  });

  it('GET /api/market/crops is 200 when every Redis command throws', async () => {
    const broken: RedisLike = {
      get: async () => {
        throw new Error('Invalid URL');
      },
      set: async () => {
        throw new Error('Invalid URL');
      },
      del: async () => {
        throw new Error('Invalid URL');
      },
    };
    __setRedisClientForTests(broken);
    clearMemoryCache();
    const res = await request(app).get('/api/market/crops');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.crops.length).toBeGreaterThanOrEqual(13);
  });

  it('GET /api/market/crops/:key/forecast is 200 when Redis throws', async () => {
    const broken: RedisLike = {
      get: async () => {
        throw new Error('connection refused');
      },
      set: async () => {
        throw new Error('connection refused');
      },
      del: async () => {
        throw new Error('connection refused');
      },
    };
    __setRedisClientForTests(broken);
    clearMemoryCache();
    const res = await request(app).get('/api/market/crops/rice/forecast');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.forecast.status).toBeDefined();
  });
});
