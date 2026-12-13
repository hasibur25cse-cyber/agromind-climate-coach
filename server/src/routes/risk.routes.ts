import { Router, Request, Response, NextFunction } from 'express';
import { RiskSnapshot } from '../models/RiskSnapshot.js';
import { AuditLog } from '../models/AuditLog.js';
import { authenticate } from '../middleware/auth.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { AppError } from '../middleware/AppError.js';
import { getAccessibleFarm } from '../services/farmAccess.js';
import {
  addDays,
  daysBetween,
  getWeatherRange,
  isValidIsoDate,
  toIsoDate,
  WeatherServiceError,
} from '../services/nasaPower.js';
import { evaluateLatestRisks, RISK_TYPES } from '../risk/engine.js';
import { publishLiveEvent } from '../services/eventBus.js';
import { dispatchWebhookEvent } from '../services/webhooks.js';

const router = Router();

const CURRENT_RISK_WINDOW_DAYS = 45;
const DEFAULT_WEATHER_WINDOW_DAYS = 30;

function currentWindow(): { startDate: string; endDate: string } {
  const endDate = toIsoDate(new Date());
  return { startDate: addDays(endDate, -(CURRENT_RISK_WINDOW_DAYS - 1)), endDate };
}

router.get(
  '/:id/risk',
  authenticate,
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.id);

      const snapshots = await RiskSnapshot.find({ farm: farm.id })
        .sort({ computedAt: -1 })
        .limit(100)
        .lean();

      const latestByType = new Map<string, (typeof snapshots)[number]>();
      for (const snapshot of snapshots) {
        if (!latestByType.has(snapshot.riskType)) latestByType.set(snapshot.riskType, snapshot);
      }

      const risks = RISK_TYPES.map((riskType) => latestByType.get(riskType)).filter(
        (snapshot): snapshot is (typeof snapshots)[number] => Boolean(snapshot),
      );
      const computedAt =
        risks.length > 0
          ? risks.reduce((latest, item) => (item.computedAt > latest ? item.computedAt : latest), risks[0].computedAt)
          : null;

      res.status(200).json({
        success: true,
        data: {
          farmId: farm.id,
          computedAt,
          risks: risks.map((snapshot) => ({
            ...snapshot,
            id: String(snapshot._id),
            farm: String(snapshot.farm),
            _id: undefined,
            __v: undefined,
          })),
          missingRiskTypes: RISK_TYPES.filter((riskType) => !latestByType.has(riskType)),
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  '/:id/risk/refresh',
  authenticate,
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.id);
      const { startDate, endDate } = currentWindow();

      let weather;
      try {
        weather = await getWeatherRange({
          latitude: farm.location?.coordinates?.[1] as number,
          longitude: farm.location?.coordinates?.[0] as number,
          startDate,
          endDate,
          forceRefresh: true,
        });
      } catch (error) {
        if (error instanceof WeatherServiceError) {
          throw new AppError(error.message, error.statusCode, error.code);
        }
        throw error;
      }

      const assessments = evaluateLatestRisks(weather, {
        crop: farm.crop?.name ?? '',
        stage: farm.crop.stage ?? null,
      });

      const computedAt = new Date();
      const dataThrough = String(assessments[0]?.inputs.dataThrough ?? weather.lastValidDate ?? '');

      const payloads = assessments.map((assessment) => ({
        farm: farm._id,
        computedAt,
        riskType: assessment.riskType,
        level: assessment.level,
        score: assessment.score,
        explanation: assessment.explanation,
        inputs: assessment.inputs,
        ruleVersion: assessment.ruleVersion,
        ruleId: assessment.ruleId,
        confidence: assessment.confidence,
        dataSources: assessment.dataSources,
      }));

      const saved = await RiskSnapshot.insertMany(payloads);

      const alertSnapshots = saved.filter(
        (snapshot) => snapshot.level === 'moderate' || snapshot.level === 'high',
      );

      await Promise.all([
        AuditLog.create({
          actor: req.user!.id,
          action: 'risk_refresh',
          entity: 'farm',
          entityId: farm.id,
          meta: {
            dataThrough,
            cacheStatus: weather.cacheStatus,
            assessed: saved.length,
            alerts: alertSnapshots.length,
          },
        }),
        ...alertSnapshots.map((snapshot) =>
          AuditLog.create({
            actor: req.user!.id,
            action: 'risk_alert',
            entity: 'farm',
            entityId: farm.id,
            meta: {
              riskType: snapshot.riskType,
              level: snapshot.level,
              ruleId: snapshot.ruleId,
              dataThrough,
              sourceUrl: weather.sourceUrl,
            },
          }),
        ),
      ]);

      // Round 3 track C: SSE live signal to the farm owner + signed
      // outbound webhook per alert (dispatch env-gated by
      // WEBHOOKS_ENABLED; fire-and-forget, never fails the refresh).
      for (const snapshot of alertSnapshots) {
        const alertPayload = {
          farmId: farm.id,
          district: farm.district,
          riskType: snapshot.riskType,
          level: snapshot.level,
          score: snapshot.score,
          ruleId: snapshot.ruleId,
          dataThrough,
        };
        publishLiveEvent({
          type: 'risk.alert',
          userId: String(farm.owner),
          district: farm.district,
          payload: alertPayload,
        });
        void dispatchWebhookEvent('risk.alert', alertPayload).catch(() => undefined);
      }

      res.status(200).json({
        success: true,
        data: {
          farmId: farm.id,
          computedAt,
          dataThrough,
          cacheStatus: weather.cacheStatus,
          completeness: weather.completeness,
          source: weather.source,
          sourceUrl: weather.sourceUrl,
          retrievedAt: weather.retrievedAt,
          risks: saved.map((snapshot) => snapshot.toJSON()),
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/:id/weather',
  authenticate,
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await getAccessibleFarm(req, req.params.id);

      const requestedStart = typeof req.query.start === 'string' ? req.query.start : null;
      const requestedEnd = typeof req.query.end === 'string' ? req.query.end : null;

      if ((requestedStart && !requestedEnd) || (!requestedStart && requestedEnd)) {
        throw new AppError('Provide both start and end dates, or neither', 400, 'INVALID_DATE_RANGE');
      }

      let startDate: string;
      let endDate: string;
      if (requestedStart && requestedEnd) {
        if (!isValidIsoDate(requestedStart) || !isValidIsoDate(requestedEnd)) {
          throw new AppError('Weather dates must use YYYY-MM-DD format', 400, 'INVALID_DATE');
        }
        if (requestedStart > requestedEnd) {
          throw new AppError('Start date must be on or before end date', 400, 'INVALID_DATE_RANGE');
        }
        const dhakaToday = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Dhaka',
        }).format(new Date());
        if (requestedEnd > dhakaToday) {
          throw new AppError(
            'Weather dates cannot be in the future (observed data only)',
            400,
            'DATE_IN_FUTURE',
          );
        }
        if (daysBetween(requestedStart, requestedEnd) + 1 > 90) {
          throw new AppError('Weather range is limited to 90 days', 400, 'WEATHER_RANGE_TOO_LONG');
        }
        startDate = requestedStart;
        endDate = requestedEnd;
      } else {
        endDate = toIsoDate(new Date());
        startDate = addDays(endDate, -(DEFAULT_WEATHER_WINDOW_DAYS - 1));
      }

      const weather = await getWeatherRange({
        latitude: farm.location.coordinates[1],
        longitude: farm.location.coordinates[0],
        startDate,
        endDate,
      });

      res.status(200).json({
        success: true,
        data: {
          farmId: farm.id,
          startDate: weather.requestedStart,
          endDate: weather.requestedEnd,
          locationKey: weather.locationKey,
          coordinates: { latitude: weather.latitude, longitude: weather.longitude },
          days: weather.days,
          units: { temperature: '°C', precipitation: 'mm', humidity: '%' },
          source: weather.source,
          sourceUrl: weather.sourceUrl,
          retrievedAt: weather.retrievedAt,
          cacheStatus: weather.cacheStatus,
          completeness: weather.completeness,
          missingDays: weather.missingDays,
          firstValidDate: weather.firstValidDate,
          lastValidDate: weather.lastValidDate,
        },
      });
    } catch (error) {
      if (error instanceof WeatherServiceError) {
        next(new AppError(error.message, error.statusCode, error.code));
        return;
      }
      next(error);
    }
  },
);

export const riskRoutes = router;
