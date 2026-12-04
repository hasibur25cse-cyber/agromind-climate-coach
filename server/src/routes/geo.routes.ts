import { Router, Request, Response } from 'express';
import { BANGLADESH_DISTRICTS, OFFICIAL_DATA_SOURCE } from '../data/districts.js';
import { CROP_CATALOG_SOURCE, listVerifiedCrops } from '../data/crops.js';

const router = Router();

// GET /api/geo/crops
// Returns the verified crop catalog used by rotation and fertilizer features.
router.get('/crops', (_req: Request, res: Response): void => {
  res.status(200).json({
    success: true,
    source: CROP_CATALOG_SOURCE,
    data: { crops: listVerifiedCrops() },
  });
});

// GET /api/geo/districts
// Returns verified administrative districts and upazilas of Bangladesh
router.get('/districts', (req: Request, res: Response): void => {
  const { division, search } = req.query;

  let results = BANGLADESH_DISTRICTS;

  if (division && typeof division === 'string') {
    results = results.filter(
      (d) => d.division.toLowerCase() === division.toLowerCase(),
    );
  }

  if (search && typeof search === 'string') {
    const q = search.toLowerCase();
    results = results.filter(
      (d) =>
        d.district.toLowerCase().includes(q) ||
        d.districtBn.includes(q) ||
        d.upazilas.some((u) => u.name.toLowerCase().includes(q) || u.nameBn.includes(q)),
    );
  }

  res.status(200).json({
    success: true,
    source: OFFICIAL_DATA_SOURCE,
    retrievedAt: '2026-10-21T00:00:00Z',
    data: results,
  });
});

export const geoRoutes = router;
