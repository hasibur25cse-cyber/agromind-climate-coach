import { Router, Request, Response } from 'express';
import { AppError } from '../middleware/AppError.js';
import {
  MARKET_DATA_SOURCE,
  MARKET_SNAPSHOT_RETRIEVED_AT,
  getMarketCropDetail,
  listMarketCrops,
} from '../data/marketData.js';

const router = Router();

// GET /api/market/crops
// Crop Market list (Round 2, Phase B1 — plan point 1). Every priced crop
// carries its source, price date, unit and market level; crops with no
// published board price return latestPrice: null (never an invented number).
router.get('/crops', (_req: Request, res: Response): void => {
  res.status(200).json({
    success: true,
    source: MARKET_DATA_SOURCE,
    retrievedAt: MARKET_SNAPSHOT_RETRIEVED_AT,
    data: { crops: listMarketCrops() },
  });
});

// GET /api/market/crops/:key
// Full crop detail: stamped price entries, related processed-form entries
// (atta / mustard oil), the flagged 2–3 month estimate (isEstimate: true),
// BBS seasonality, demand/availability notes, EPB export info and the
// production-cost anchor where an official one exists.
router.get('/crops/:key', (req: Request, res: Response): void => {
  const detail = getMarketCropDetail(req.params.key);
  if (!detail) {
    throw new AppError('Market crop not found', 404, 'NOT_FOUND');
  }
  res.status(200).json({
    success: true,
    source: MARKET_DATA_SOURCE,
    retrievedAt: MARKET_SNAPSHOT_RETRIEVED_AT,
    data: detail,
  });
});

export const marketRoutes = router;
