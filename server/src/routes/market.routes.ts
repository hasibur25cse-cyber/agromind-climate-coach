import { Router, Request, Response, NextFunction } from 'express';
import { AppError } from '../middleware/AppError.js';
import {
  MARKET_DATA_SOURCE,
  MARKET_SNAPSHOT_RETRIEVED_AT,
  getMarketCropDetail,
  listMarketCrops,
} from '../data/marketData.js';
import { cacheGetJson, cacheSetJson } from '../services/cache.js';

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
  const cached = await cacheGetJson<MarketResponseBody>(cacheKey);
  if (cached && cached.success === true) {
    res.status(200).json(cached);
    return;
  }
  const body = build();
  if (!body) {
    throw new AppError('Market crop not found', 404, 'NOT_FOUND');
  }
  await cacheSetJson(cacheKey, body, MARKET_CACHE_TTL_SECONDS);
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

export const marketRoutes = router;
