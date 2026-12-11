import { Router, Request, Response, NextFunction } from 'express';
import { AppError } from '../middleware/AppError.js';
import {
  FORECAST_SOURCE,
  ForecastUpstreamError,
  getDistrictForecast,
} from '../services/weatherForecast.js';

const router = Router();

// GET /api/weather/forecast?district=Dhaka
// 7-day Open-Meteo forecast for the district centroid. This is a labelled
// forecast of the coming days — separate from the NASA POWER observed-data
// pipeline. Unknown district -> 400; upstream failure -> 502 with an honest
// error (never a fabricated forecast).
router.get(
  '/forecast',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const district = typeof req.query.district === 'string' ? req.query.district : '';
      if (!district.trim()) {
        throw new AppError('A district is required', 400, 'DISTRICT_REQUIRED');
      }
      const forecast = await getDistrictForecast(district);
      if (!forecast) {
        throw new AppError(`Unknown district: ${district}`, 400, 'UNKNOWN_DISTRICT');
      }
      res.status(200).json({
        success: true,
        source: FORECAST_SOURCE,
        retrievedAt: forecast.retrievedAt.toISOString(),
        data: {
          district: forecast.district,
          districtBn: forecast.districtBn,
          days: forecast.days,
        },
      });
    } catch (error) {
      if (error instanceof ForecastUpstreamError) {
        next(
          new AppError(
            'Weather forecast is temporarily unavailable. Please try again later.',
            502,
            'FORECAST_UNAVAILABLE',
          ),
        );
        return;
      }
      next(error);
    }
  },
);

export const weatherRoutes = router;
