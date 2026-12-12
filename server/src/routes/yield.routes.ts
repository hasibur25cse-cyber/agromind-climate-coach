import { Router, Request, Response } from 'express';
import { AppError } from '../middleware/AppError.js';
import { getMarketCropDetail } from '../data/marketData.js';
import {
  CROP_YIELDS,
  YIELD_BAND_PERCENT,
  YIELD_SOURCE,
  YIELD_SOURCE_YEAR,
  getCropYield,
} from '../data/yieldData.js';

const router = Router();

// GET /api/yield/:cropKey
// Verified BBS average yield (kg/acre, 2024-25) for the yield estimator.
// Crops without a verified figure (e.g. paddy — BBS rice yield is milled
// rice) return available: false so the client hides the estimator rather
// than guessing. Expected income may only be derived when incomePrice is
// present: a dated board price per kg for the same produce form.

// GET /api/yield — all verified BBS yield figures (Round-3 track E,
// Plotly yield-comparison chart on About-AI). Same source stamps as the
// per-crop endpoint; no figure without a BBS table entry.
router.get('/', (_req: Request, res: Response): void => {
  res.status(200).json({
    success: true,
    source: YIELD_SOURCE,
    data: {
      sourceYear: YIELD_SOURCE_YEAR,
      bandPercent: YIELD_BAND_PERCENT,
      crops: CROP_YIELDS.map((crop) => ({
        cropKey: crop.cropKey,
        variants: crop.variants,
      })),
    },
  });
});

router.get('/:cropKey' , (req: Request, res: Response): void => {
  const cropKey = req.params.cropKey;
  const market = getMarketCropDetail(cropKey);
  if (!market) {
    throw new AppError('Crop not found', 404, 'NOT_FOUND');
  }
  const cropYield = getCropYield(cropKey);
  const price = market.latestPrice;
  const incomePrice =
    cropYield?.incomeFromBoardPrice && price && price.unit === 'kg'
      ? {
          low: price.low,
          high: price.high,
          currency: price.currency,
          unit: price.unit,
          priceDate: price.priceDate,
          marketLevel: price.marketLevel,
          source: price.source,
        }
      : null;

  res.status(200).json({
    success: true,
    source: YIELD_SOURCE,
    data: {
      cropKey,
      available: cropYield !== null,
      sourceYear: YIELD_SOURCE_YEAR,
      bandPercent: YIELD_BAND_PERCENT,
      methodNote:
        'National average yield per acre (BBS, 2024-25) with an indicative ' +
        `±${YIELD_BAND_PERCENT}% band. Actual yield varies with variety, soil, ` +
        'weather and care. This is an estimate, not a forecast.',
      variants: cropYield?.variants ?? [],
      formNote: cropYield?.formNote ?? null,
      incomePrice,
    },
  });
});

export const yieldRoutes = router;
