import { Router } from 'express';
import { z } from 'zod';
import type { SustainabilityPractice } from '@agromind/shared';
import { Farm, SUSTAINABILITY_PRACTICES } from '../models/Farm.js';
import { LedgerEntry } from '../models/LedgerEntry.js';
import { RiskSnapshot } from '../models/RiskSnapshot.js';
import { authenticate } from '../middleware/auth.js';
import { roleGuard } from '../middleware/roleGuard.js';
import { validate } from '../middleware/validate.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { AppError } from '../middleware/AppError.js';
import { assertLedgerReadAccess } from './ledger.routes.js';
import { getNdviSummary } from '../services/modisNdvi.js';
import {
  computeCreditReadiness,
  computeSustainability,
  type SustainabilityNdvi,
} from '../services/farmCards.js';

const router = Router();

const practicesSchema = z
  .object({
    practices: z
      .array(
        z.enum(
          SUSTAINABILITY_PRACTICES as [
            SustainabilityPractice,
            ...SustainabilityPractice[],
          ],
        ),
      )
      .max(SUSTAINABILITY_PRACTICES.length),
  })
  .strict();

async function loadFarm(id: string) {
  const farm = await Farm.findById(id);
  if (!farm) throw new AppError('Farm not found', 404, 'NOT_FOUND');
  return farm;
}

/**
 * Round-4 Track A farm cards. Read access is exactly the ledger rule
 * (owner, admin, or officer in own district / assigned); only the owning
 * farmer writes practices. Scores are computed on the fly from existing
 * records — the computation is a few indexed queries, so no cache layer
 * (and no stale score after a ledger edit) is needed.
 */

// GET /api/farms/:id/credit-readiness — transparent estimate from the
// farmer's own records; explicitly not a loan decision (UI states this).
router.get(
  '/:id/credit-readiness',
  authenticate,
  roleGuard('farmer', 'officer', 'admin'),
  validateObjectId('id'),
  async (req, res, next) => {
    try {
      const farm = await loadFarm(req.params.id);
      assertLedgerReadAccess(farm, req.user!);

      const [entries, riskSnapshotCount] = await Promise.all([
        LedgerEntry.find({ farm: farm.id }).select('type amountTk date').lean(),
        RiskSnapshot.countDocuments({ farm: farm.id }),
      ]);

      const historySeasons = new Set(
        (farm.cropHistory ?? []).map((crop) => `${crop.season}-${crop.year}`),
      );
      const currentCropCount =
        farm.crops && farm.crops.length > 0 ? farm.crops.length : farm.crop?.name ? 1 : 0;
      const soilTest = farm.soilTest;
      const hasSoilTest = Boolean(
        soilTest &&
          (soilTest.ph !== undefined ||
            soilTest.organicMatterPercent !== undefined ||
            soilTest.nitrogenPpm !== undefined ||
            soilTest.phosphorusPpm !== undefined ||
            soilTest.potassiumPpm !== undefined),
      );

      const result = computeCreditReadiness({
        ledgerEntries: entries.map((entry) => ({
          type: entry.type,
          amountTk: entry.amountTk,
          date: entry.date,
        })),
        currentCropCount,
        historySeasonCount: historySeasons.size,
        riskSnapshotCount,
        profile: {
          hasSize: typeof farm.sizeInDecimal === 'number' && farm.sizeInDecimal > 0,
          hasSoilType: Boolean(farm.soilType),
          hasWaterSource: Boolean(farm.waterSource),
          hasSoilTest,
          hasPreciseLocation:
            farm.locationSource === 'gps' || farm.locationSource === 'map',
        },
      });

      res.json({
        success: true,
        data: { farmId: farm.id, ...result, computedAt: new Date().toISOString() },
      });
    } catch (error) {
      next(error);
    }
  },
);

// GET /api/farms/:id/sustainability — indicative score from self-reported
// practices + the existing MODIS NDVI summary (same source/cache as the
// NDVI card). Missing NDVI lowers maxScore instead of scoring zero.
router.get(
  '/:id/sustainability',
  authenticate,
  roleGuard('farmer', 'officer', 'admin'),
  validateObjectId('id'),
  async (req, res, next) => {
    try {
      const farm = await loadFarm(req.params.id);
      assertLedgerReadAccess(farm, req.user!);

      const coordinates = farm.location?.coordinates;
      const longitude = Array.isArray(coordinates) ? coordinates[0] : undefined;
      const latitude = Array.isArray(coordinates) ? coordinates[1] : undefined;
      const hasCoordinates =
        typeof latitude === 'number' &&
        typeof longitude === 'number' &&
        Number.isFinite(latitude) &&
        Number.isFinite(longitude) &&
        !(latitude === 0 && longitude === 0);

      let ndvi: SustainabilityNdvi = {
        available: false,
        meanNdvi: null,
        trend: null,
        observations: 0,
        sourceName: 'MODIS MOD13Q1 NDVI (ORNL DAAC)',
        retrievedAt: new Date().toISOString(),
      };
      if (hasCoordinates) {
        const summary = await getNdviSummary(latitude, longitude, { years: 1 });
        ndvi = {
          available: summary.available,
          meanNdvi: summary.meanNdvi,
          trend: summary.trend,
          observations: summary.observations?.length ?? summary.composites,
          sourceName: summary.sourceName,
          retrievedAt: summary.retrievedAt.toISOString(),
        };
      }

      const result = computeSustainability({
        practices: farm.sustainabilityPractices ?? [],
        ndvi,
      });

      res.json({
        success: true,
        data: { farmId: farm.id, ...result, computedAt: new Date().toISOString() },
      });
    } catch (error) {
      next(error);
    }
  },
);

// PUT /api/farms/:id/sustainability/practices — owner-only checklist save.
router.put(
  '/:id/sustainability/practices',
  authenticate,
  roleGuard('farmer'),
  validateObjectId('id'),
  validate({ body: practicesSchema }),
  async (req, res, next) => {
    try {
      const farm = await loadFarm(req.params.id);
      if (String(farm.owner) !== req.user!.id) {
        throw new AppError(
          'Only the farm owner can update sustainability practices',
          403,
          'FORBIDDEN',
        );
      }
      farm.sustainabilityPractices = [
        ...new Set(req.body.practices as SustainabilityPractice[]),
      ];
      await farm.save();
      res.json({
        success: true,
        data: { farmId: farm.id, practices: farm.sustainabilityPractices },
      });
    } catch (error) {
      next(error);
    }
  },
);

export const farmCardsRoutes = router;
