import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { BacktestRun } from '../models/BacktestRun.js';
import { AuditLog } from '../models/AuditLog.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { AppError } from '../middleware/AppError.js';
import { getAccessibleFarm } from '../services/farmAccess.js';
import {
  addDays,
  daysBetween,
  getWeatherChunked,
  isValidIsoDate,
  toIsoDate,
  WeatherServiceError,
} from '../services/nasaPower.js';
import { runBacktest } from '../risk/engine.js';

const router = Router();

const MAX_BACKTEST_DAYS = 366;
const WARMUP_DAYS = 30;
const NASA_POWER_FIRST_DAY = '1981-01-01';

const backtestSchema = z.object({
  periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'periodStart must use YYYY-MM-DD'),
  periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'periodEnd must use YYYY-MM-DD'),
});

router.post(
  '/:id/backtest',
  authenticate,
  validateObjectId('id'),
  validate({ body: backtestSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.id);
      const { periodStart, periodEnd } = req.body as z.infer<typeof backtestSchema>;

      if (!isValidIsoDate(periodStart) || !isValidIsoDate(periodEnd)) {
        throw new AppError('Back-test dates must be valid YYYY-MM-DD dates', 400, 'INVALID_DATE');
      }
      if (periodStart > periodEnd) {
        throw new AppError('periodStart must be on or before periodEnd', 400, 'INVALID_DATE_RANGE');
      }
      if (periodStart < NASA_POWER_FIRST_DAY) {
        throw new AppError('NASA POWER daily data starts on 1981-01-01', 400, 'DATE_OUT_OF_RANGE');
      }

      const today = toIsoDate(new Date());
      if (periodEnd >= today) {
        throw new AppError('Back-test periods must end before today', 400, 'BACKTEST_NOT_RETROSPECTIVE');
      }

      const periodDays = daysBetween(periodStart, periodEnd) + 1;
      if (periodDays > MAX_BACKTEST_DAYS) {
        throw new AppError(
          `Back-test periods are limited to ${MAX_BACKTEST_DAYS} days`,
          400,
          'BACKTEST_RANGE_TOO_LONG',
        );
      }

      const requestedWarmupStart = addDays(periodStart, -WARMUP_DAYS);
      const warmupStart =
        requestedWarmupStart < NASA_POWER_FIRST_DAY ? NASA_POWER_FIRST_DAY : requestedWarmupStart;

      let weather;
      try {
        weather = await getWeatherChunked({
          latitude: farm.location.coordinates[1],
          longitude: farm.location.coordinates[0],
          startDate: warmupStart,
          endDate: periodEnd,
        });
      } catch (error) {
        if (error instanceof WeatherServiceError) {
          throw new AppError(error.message, error.statusCode, error.code);
        }
        throw error;
      }

      const result = runBacktest({
        weather,
        farm: { crop: farm.crop.name, stage: farm.crop.stage ?? null },
        startDate: periodStart,
        endDate: periodEnd,
      });

      // Honest empty state (fix 2026-12-13): when NASA POWER has no
      // complete day in the period, this is "no data yet" — a positive
      // 200 state the client renders as such, not an error and not a
      // fabricated run. No BacktestRun is saved for empty data.
      if (result.daysEvaluated === 0) {
        res.status(200).json({
          success: true,
          data: {
            status: 'no_data',
            runId: null,
            farmId: farm.id,
            periodStart,
            periodEnd,
            alertsCount: 0,
            alerts: [],
            dataSource: 'NASA POWER',
            dataSourceUrl: weather.sourceUrl,
            ruleVersion: result.ruleVersion,
            retrospective: true,
            daysEvaluated: 0,
            daysMissing: result.daysMissing,
            createdAt: new Date().toISOString(),
          },
        });
        return;
      }

      const run = await BacktestRun.create({
        farm: farm._id,
        periodStart,
        periodEnd,
        alerts: result.alerts,
        dataSource: 'NASA POWER',
        dataSourceUrl: weather.sourceUrl,
        ruleVersion: result.ruleVersion,
        retrospective: true,
        daysEvaluated: result.daysEvaluated,
        daysMissing: result.daysMissing,
      });

      await AuditLog.create({
        actor: req.user!.id,
        action: 'backtest_run',
        entity: 'farm',
        entityId: farm.id,
        meta: {
          runId: run.id,
          periodStart,
          periodEnd,
          alerts: result.alerts.length,
          daysEvaluated: result.daysEvaluated,
          daysMissing: result.daysMissing,
          cacheStatus: weather.cacheStatus,
        },
      });

      res.status(201).json({
        success: true,
        data: {
          status: 'ok',
          runId: run.id,
          farmId: farm.id,
          periodStart,
          periodEnd,
          alertsCount: result.alerts.length,
          alerts: result.alerts,
          dataSource: 'NASA POWER',
          dataSourceUrl: weather.sourceUrl,
          ruleVersion: result.ruleVersion,
          retrospective: true,
          daysEvaluated: result.daysEvaluated,
          daysMissing: result.daysMissing,
          createdAt: run.createdAt,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/:id/backtest/:runId',
  authenticate,
  validateObjectId('id'),
  validateObjectId('runId'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.id);

      const run = await BacktestRun.findOne({ _id: req.params.runId, farm: farm._id });
      if (!run) {
        throw new AppError('Back-test run not found for this farm', 404, 'NOT_FOUND');
      }

      // Same shape as POST /backtest (the client's BacktestRun type):
      // returning the raw model ({id, farm, no alertsCount}) broke any
      // consumer reading runId/farmId/alertsCount from a fetched run.
      res.status(200).json({
        success: true,
        data: {
          status: 'ok',
          runId: run.id,
          farmId: farm.id,
          periodStart: run.periodStart,
          periodEnd: run.periodEnd,
          alertsCount: run.alerts.length,
          alerts: run.alerts,
          dataSource: run.dataSource,
          dataSourceUrl: run.dataSourceUrl,
          ruleVersion: run.ruleVersion,
          retrospective: run.retrospective,
          daysEvaluated: run.daysEvaluated,
          daysMissing: run.daysMissing,
          createdAt: run.createdAt,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

export const backtestRoutes = router;
