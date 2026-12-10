import { Router, Request, Response } from 'express';
import { getCropPestProfile, PEST_RISK_SOURCE } from '../data/pestRisks.js';
import { getCropCatalogEntry, inferCropKeyFromText } from '../data/crops.js';
import { AppError } from '../middleware/AppError.js';

const router = Router();

// GET /api/pests?crop=rice
// Pest & weather-risk awareness for one crop (Round 2, Phase B2 — point 9):
// the major pests/diseases of the crop in Bangladesh, the crop age / stage
// window in which each typically attacks, and the crop's weather risks.
// Awareness only — no pesticide names or doses are served here.
router.get('/', (req: Request, res: Response): void => {
  const raw = typeof req.query.crop === 'string' ? req.query.crop.trim() : '';
  if (!raw) {
    throw new AppError('Query parameter "crop" is required', 400, 'MISSING_CROP');
  }

  const lowered = raw.toLowerCase();
  const key = getCropCatalogEntry(lowered) ? lowered : (inferCropKeyFromText(raw) ?? lowered);
  const profile = getCropPestProfile(key);
  if (!profile) {
    throw new AppError(`No pest-risk information available for crop "${raw}"`, 404, 'NOT_FOUND');
  }

  const entry = getCropCatalogEntry(profile.crop);
  res.status(200).json({
    success: true,
    source: PEST_RISK_SOURCE,
    data: {
      crop: profile.crop,
      cropName: entry?.nameEn ?? profile.crop,
      cropNameBn: entry?.nameBn ?? profile.crop,
      pests: profile.pests,
      weatherRisks: profile.weatherRisks,
    },
  });
});

export const pestRoutes = router;
