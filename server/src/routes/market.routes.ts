import { Router, Request, Response, NextFunction } from 'express';
import { AppError } from '../middleware/AppError.js';
import {
  MARKET_DATA_SOURCE,
  MARKET_SNAPSHOT_RETRIEVED_AT,
  getMarketCropDetail,
  listMarketCrops,
} from '../data/marketData.js';
import { cacheGetJson, cacheSetJson } from '../services/cache.js';
import { forecastPrices } from '../services/insights.js';

const router = Router();

/**
 * Track 5: market responses are cached (Redis when REDIS_URL is set,
 * in-memory otherwise) for one hour. The underlying data is a dated
 * board snapshot that only changes on an approved weekly refresh +
 * deploy, so a 1-hour TTL can never serve a stale price beyond a
 * deploy. Cache failures never break the request.
 */
export const MARKET_CACHE_TTL_SECONDS = 60 * 60;

interface MarketResponseBody {
  success: true;
  source: typeof MARKET_DATA_SOURCE;
  retrievedAt: typeof MARKET_SNAPSHOT_RETRIEVED_AT;
  data: unknown;
}

async function sendCached(
  res: Response,
  cacheKey: string,
  build: () => MarketResponseBody | null,
): Promise<void> {
  // Cache is an optimisation only: any cache-layer failure (including a
  // misconfigured REDIS_URL) must fall through to the direct build,
  // never a 500 (2026-12-13 production regression).
  let cached: MarketResponseBody | null = null;
  try {
    cached = await cacheGetJson<MarketResponseBody>(cacheKey);
  } catch {
    cached = null;
  }
  if (cached && cached.success === true) {
    res.status(200).json(cached);
    return;
  }
  const body = build();
  if (!body) {
    throw new AppError('Market crop not found', 404, 'NOT_FOUND');
  }
  try {
    await cacheSetJson(cacheKey, body, MARKET_CACHE_TTL_SECONDS);
  } catch {
    // Response is already built; caching failure is not the client's problem.
  }
  res.status(200).json(body);
}

// GET /api/market/crops
// Crop Market list (Round 2, Phase B1 — plan point 1). Every priced crop
// carries its source, price date, unit and market level; crops with no
// published board price return latestPrice: null (never an invented number).
router.get('/crops', (_req: Request, res: Response, next: NextFunction): void => {
  sendCached(res, 'market:crops', () => ({
    success: true,
    source: MARKET_DATA_SOURCE,
    retrievedAt: MARKET_SNAPSHOT_RETRIEVED_AT,
    data: { crops: listMarketCrops() },
  })).catch(next);
});

// GET /api/market/crops/:key
// Full crop detail: stamped price entries, related processed-form entries
// (atta / mustard oil), the flagged 2–3 month estimate (isEstimate: true),
// BBS seasonality, demand/availability notes, EPB export info and the
// production-cost anchor where an official one exists.
router.get('/crops/:key', (req: Request, res: Response, next: NextFunction): void => {
  sendCached(res, `market:crops:${req.params.key}`, () => {
    const detail = getMarketCropDetail(req.params.key);
    if (!detail) return null;
    return {
      success: true,
      source: MARKET_DATA_SOURCE,
      retrievedAt: MARKET_SNAPSHOT_RETRIEVED_AT,
      data: detail,
    };
  }).catch(next);
});


// GET /api/market/crops/:key/forecast
// Round-3 track E: Holt linear-trend price forecast from the REAL dated
// board-price history only. Sparse history (the current seed has one
// point per crop) returns an explicit insufficient_history state with
// NO forecast values — points are never invented to fill the chart.
router.get('/crops/:key/forecast', (req: Request, res: Response, next: NextFunction): void => {
  sendCached(res, `market:crops:${req.params.key}:forecast`, () => {
    const detail = getMarketCropDetail(req.params.key);
    if (!detail) return null;
    const history = detail.priceHistory;
    // Forecast is an optional enrichment: if it ever throws, serve the
    // real history with an explicit unavailable state instead of a 500.
    let forecast: ReturnType<typeof forecastPrices> | { status: 'unavailable' };
    try {
      forecast = forecastPrices(
        history.map((point) => ({
          date: point.priceDate,
          value: (point.low + point.high) / 2,
        })),
      );
    } catch {
      forecast = { status: 'unavailable' };
    }
    const last = history[history.length - 1];
    return {
      success: true,
      source: MARKET_DATA_SOURCE,
      retrievedAt: MARKET_SNAPSHOT_RETRIEVED_AT,
      data: {
        cropKey: req.params.key,
        isEstimate: true,
        unit: last?.unit ?? null,
        currency: last?.currency ?? null,
        market: last?.market ?? null,
        marketLevel: last?.marketLevel ?? null,
        history: history.map((point) => ({
          date: point.priceDate,
          low: point.low,
          high: point.high,
          mid: (point.low + point.high) / 2,
          source: point.source,
        })),
        forecast,
      },
    };
  }).catch(next);
});

export const marketRoutes = router;
