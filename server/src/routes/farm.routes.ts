import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { Farm } from '../models/Farm.js';
import { RiskSnapshot } from '../models/RiskSnapshot.js';
import { AdviceRecord } from '../models/AdviceRecord.js';
import { AdviceFeedback } from '../models/AdviceFeedback.js';
import { BacktestRun } from '../models/BacktestRun.js';
import { AuditLog } from '../models/AuditLog.js';
import { CropCareLog } from '../models/CropCareLog.js';
import { LedgerEntry } from '../models/LedgerEntry.js';
import { OfficerMessage } from '../models/OfficerMessage.js';
import { FarmerNote } from '../models/FarmerNote.js';
import { OfficerNote } from '../models/OfficerNote.js';
import { RotationPlan } from '../models/RotationPlan.js';
import { RotationEvaluation } from '../models/RotationEvaluation.js';
import { authenticate } from '../middleware/auth.js';
import { roleGuard } from '../middleware/roleGuard.js';
import { validate } from '../middleware/validate.js';
import { AppError } from '../middleware/AppError.js';
import { CropStage } from '@agromind/shared';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { districtMatchClauses, districtsMatch, resolveDistrict } from '../services/districtScope.js';
import { getNdviSummary } from '../services/modisNdvi.js';
import { detectNdviAnomalies, weatherDeviation } from '../services/insights.js';
import { getWeatherRange } from '../services/nasaPower.js';
import { BANGLADESH_DISTRICTS } from '../data/districts.js';

/**
 * District must be one of the 64 (any recognised spelling) and the
 * upazila must belong to it. Free-text districts silently broke officer
 * scoping; free-text upazilas broke area filters. Returns canonical
 * spellings to store.
 */
function canonicalDistrictUpazila(district: string, upazila: string): { district: string; upazila: string } {
  const resolved = resolveDistrict(district);
  if (!resolved?.matched) {
    throw new AppError('District must be selected from the district list', 400, 'INVALID_DISTRICT');
  }
  const entry = BANGLADESH_DISTRICTS.find((d) => d.district === resolved.canonical);
  const wanted = upazila.trim().toLowerCase();
  const match = entry?.upazilas.find(
    (u) => u.name.toLowerCase() === wanted || u.nameBn === upazila.trim(),
  );
  if (!match) {
    throw new AppError('Upazila does not belong to the selected district', 400, 'INVALID_UPAZILA');
  }
  return { district: resolved.canonical, upazila: match.name };
}

const router = Router();

const soilTestSchema = z
  .object({
    ph: z.number().min(0).max(14).optional(),
    organicMatterPercent: z.number().min(0).max(100).optional(),
    nitrogenPpm: z.number().min(0).optional(),
    phosphorusPpm: z.number().min(0).optional(),
    potassiumPpm: z.number().min(0).optional(),
    testedAt: z.string().datetime().optional().or(z.string().date().optional()),
    sourceNote: z.string().trim().max(200).optional(),
  })
  .strict();

const cropEntrySchema = z.object({
  id: z.string().optional(),
  _id: z.string().optional(),
  name: z.string().trim().min(1).max(120),
  variety: z.string().trim().max(120).optional(),
  areaValue: z.number().min(0).optional(),
  areaUnit: z.enum(['decimal', 'bigha']).optional(),
  plantingDate: z.string().datetime().optional().or(z.string().date().optional()),
  stage: z.enum(['sowing', 'vegetative', 'flowering', 'ripening', 'harvest'] as [CropStage, ...CropStage[]]).optional(),
  expectedHarvestDate: z.string().datetime().optional().or(z.string().date().optional()),
  nextTask: z.object({
    type: z.enum(['irrigation', 'fertilizer', 'pesticide', 'observation', 'other']),
    date: z.string().datetime().optional().or(z.string().date().optional()),
    note: z.string().trim().max(500).optional(),
  }).optional(),
});

  const farmCreateSchema = z.object({
  name: z.string().trim().min(1, 'Farm name is required').max(120),
  location: z.object({
    type: z.literal('Point').default('Point'),
    coordinates: z
      .tuple([
        z.number().min(88.0, 'Longitude must be within Bangladesh region (>= 88.0)').max(93.0),
        z.number().min(20.5, 'Latitude must be within Bangladesh region (>= 20.5)').max(27.0),
      ])
      .describe('[longitude, latitude]'),
  }),
    locationSource: z.enum(['gps', 'map', 'district']).optional(),
  district: z.string().trim().min(1, 'District is required').max(100),
  upazila: z.string().trim().min(1, 'Upazila is required').max(100),
  sizeInDecimal: z.number().positive().max(10_000_000).optional(),
  crop: z.object({
    name: z.string().trim().min(1, 'Crop name is required').max(120),
    variety: z.string().trim().max(120).optional(),
    plantingDate: z.string().datetime().optional().or(z.string().date().optional()),
    stage: z
      .enum(['sowing', 'vegetative', 'flowering', 'ripening', 'harvest'] as [
        CropStage,
        ...CropStage[],
      ])
      .optional(),
  }),
  soilType: z.string().trim().max(120).optional(),
  soilTest: soilTestSchema.optional(),
  waterSource: z.string().trim().max(120).optional(),
  notes: z.string().max(1000).optional(),
    ownerName: z.string().trim().max(100).optional(),
    ownerPhone: z.string().trim().max(30).optional(),
    crops: z.array(cropEntrySchema).max(50).optional(),
});

const farmUpdateSchema = farmCreateSchema.partial();

const paginationQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  district: z.string().optional(),
});

type FarmReadAccessFarm = {
  owner: { toString(): string };
  district: string;
  assignedOfficer?: { toString(): string } | null;
};

/**
 * Read-access rule shared by GET /api/farms/:id and GET /api/farms/:id/ndvi:
 * the owner and admins may read any farm; officers may read farms in their
 * own district or assigned to them; everyone else is forbidden.
 */
function assertFarmReadAccess(farm: FarmReadAccessFarm, user: NonNullable<Request['user']>): void {
  const isOwner = farm.owner.toString() === user.id;
  const isAdmin = user.role === 'admin';
  const isOfficer = user.role === 'officer';

  // Owner always reads their own farm (role may have changed
  // farmer -> officer after creation; write access already allows it).
  if (isOwner) return;

  if (!isAdmin && !isOfficer) {
    throw new AppError('Access forbidden to this farm', 403, 'FORBIDDEN');
  }

  // Additional officer access control: officers may only access farms
  // in their own district or where assignedOfficer equals them
  if (isOfficer && user.district) {
    const farmInOwnDistrict = districtsMatch(farm.district, user.district);
    const farmAssignedToOfficer = farm.assignedOfficer?.toString() === user.id;
    if (!farmInOwnDistrict && !farmAssignedToOfficer) {
      throw new AppError('Access forbidden to this farm. Officers may only access farms in their own district or where assigned.', 403, 'FORBIDDEN');
    }
  }

  if (isOfficer && !user.district && farm.assignedOfficer?.toString() !== user.id) {
    throw new AppError('Access forbidden to this farm. Officers must have a district assigned or be the assigned officer.', 403, 'FORBIDDEN');
  }
}

// GET /api/farms
router.get(
  '/',
  authenticate,
  roleGuard('farmer', 'officer', 'admin'),
  validate({ query: paginationQuerySchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = Number(req.query.page) || 1;
      const limit = Number(req.query.limit) || 20;
      const skip = (page - 1) * limit;

      const filter: Record<string, unknown> = {};

      if (req.user!.role === 'farmer') {
        filter.owner = req.user!.id;
      } else if (req.user!.role === 'officer') {
        // Officers may access farms in their own district OR where assignedOfficer equals them.
        // District comparison is normalized (case/Bangla/whitespace) because the officer's
        // district is free text while farms store the canonical onboarding district name.
        const ownDistrict = resolveDistrict(req.user!.district);
        const requestedDistrict = resolveDistrict(
          typeof req.query.district === 'string' ? req.query.district : undefined,
        );

        if (requestedDistrict && (!ownDistrict || !districtsMatch(requestedDistrict.canonical, ownDistrict.canonical))) {
          throw new AppError('Officers may only request their own district', 403, 'FORBIDDEN');
        }

        const scope: Record<string, unknown>[] = [
          { assignedOfficer: req.user!.id },
          { owner: req.user!.id },
        ];
        if (ownDistrict) scope.push(...districtMatchClauses(ownDistrict.canonical));
        filter.$or = scope;
      } else if (req.user!.role === 'admin') {
        if (req.query.district) {
          filter.$or = districtMatchClauses(String(req.query.district));
        }
      }

      const [farms, total] = await Promise.all([
        Farm.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
        Farm.countDocuments(filter),
      ]);

      res.status(200).json({
        success: true,
        data: farms.map((f) => f.toJSON()),
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
          hasMore: skip + farms.length < total,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

// POST /api/farms
router.post(
  '/',
  authenticate,
  roleGuard('farmer', 'admin'),
  validate({ body: farmCreateSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const place = canonicalDistrictUpazila(req.body.district, req.body.upazila);
      const farmData = {
        ...req.body,
        // Store canonical spellings so officer scoping matches regardless
        // of how the client spelled them (fixes #21/#24).
        district: place.district,
        upazila: place.upazila,
        owner: req.user!.id,
      };

      const farm = await Farm.create(farmData);

      // Log farm creation
      await AuditLog.create({
        actor: req.user!.id,
        action: 'farm_create',
        entity: 'farm',
        entityId: farm.id,
        meta: { district: farm.district, upazila: farm.upazila },
      });

      res.status(201).json({
        success: true,
        data: farm.toJSON(),
        message: 'Farm created successfully',
      });
    } catch (error) {
      next(error);
    }
  },
);

// GET /api/farms/:id
router.get(
  '/:id',
  authenticate,
  roleGuard('farmer', 'officer', 'admin'),
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await Farm.findById(req.params.id);
      if (!farm) {
        throw new AppError('Farm not found', 404, 'NOT_FOUND');
      }

      assertFarmReadAccess(farm, req.user!);

      res.status(200).json({
        success: true,
        data: farm.toJSON(),
      });
    } catch (error) {
      next(error);
    }
  },
);

// GET /api/farms/:id/ndvi — MODIS NDVI observation series for the farm's
// coordinates (last 12 months of 16-day composites). Missing/invalid
// coordinates and upstream MODIS failure both return an honest
// `available: false` payload; NDVI points are never fabricated.
router.get(
  '/:id/ndvi',
  authenticate,
  roleGuard('farmer', 'officer', 'admin'),
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await Farm.findById(req.params.id);
      if (!farm) {
        throw new AppError('Farm not found', 404, 'NOT_FOUND');
      }

      assertFarmReadAccess(farm, req.user!);

      const coordinates = farm.location?.coordinates;
      const longitude = Array.isArray(coordinates) ? coordinates[0] : undefined;
      const latitude = Array.isArray(coordinates) ? coordinates[1] : undefined;
      const hasCoordinates =
        typeof latitude === 'number' &&
        typeof longitude === 'number' &&
        Number.isFinite(latitude) &&
        Number.isFinite(longitude) &&
        !(latitude === 0 && longitude === 0);

      const base = {
        farmId: farm.id,
        locationSource: farm.locationSource ?? 'district',
        sourceName: 'MODIS MOD13Q1 NDVI (ORNL DAAC)',
      };

      if (!hasCoordinates) {
        res.status(200).json({
          success: true,
          data: {
            ...base,
            available: false,
            reason: 'no_coordinates',
            coordinates: null,
            observations: [],
            composites: 0,
            meanNdvi: null,
            trend: null,
            startDate: null,
            endDate: null,
            sourceUrl: null,
            retrievedAt: new Date().toISOString(),
          },
        });
        return;
      }

      const summary = await getNdviSummary(latitude, longitude, { years: 1 });

      res.status(200).json({
        success: true,
        data: {
          ...base,
          available: summary.available,
          reason: summary.available ? null : 'upstream_unavailable',
          coordinates: { latitude, longitude },
          observations: summary.observations ?? [],
          composites: summary.composites,
          meanNdvi: summary.meanNdvi,
          trend: summary.trend,
          startDate: summary.startDate ?? null,
          endDate: summary.endDate ?? null,
          sourceName: summary.sourceName,
          sourceUrl: summary.sourceUrl,
          retrievedAt: summary.retrievedAt.toISOString(),
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

// PATCH /api/farms/:id
router.patch(
  '/:id',
  authenticate,
  roleGuard('farmer', 'officer', 'admin'),
  validateObjectId('id'),
  validate({ body: farmUpdateSchema }),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await Farm.findById(req.params.id);
      if (!farm) {
        throw new AppError('Farm not found', 404, 'NOT_FOUND');
      }

      const isOwner = farm.owner.toString() === req.user!.id;
      const isAdmin = req.user!.role === 'admin';

      if (!isOwner && !isAdmin) {
        throw new AppError('Forbidden: only the farm owner or an administrator can modify this farm', 403, 'FORBIDDEN');
      }

      if (Array.isArray(req.body.crops)) {
        const ids = req.body.crops
          .map((c: { _id?: string; id?: string }) => c._id ?? c.id)
          .filter(Boolean);
        if (new Set(ids).size !== ids.length) {
          throw new AppError('Crop entries must not share the same id', 400, 'DUPLICATE_CROP_ID');
        }
      }
      Object.assign(farm, req.body);
      if (typeof req.body.district === 'string' || typeof req.body.upazila === 'string') {
        const place = canonicalDistrictUpazila(farm.district, farm.upazila);
        farm.district = place.district;
        farm.upazila = place.upazila;
      }
      await farm.save();

      res.status(200).json({
        success: true,
        data: farm.toJSON(),
        message: 'Farm updated successfully',
      });
    } catch (error) {
      next(error);
    }
  },
);

// DELETE /api/farms/:id
router.delete(
  '/:id',
  authenticate,
  roleGuard('farmer', 'officer', 'admin'),
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await Farm.findById(req.params.id);
      if (!farm) {
        throw new AppError('Farm not found', 404, 'NOT_FOUND');
      }

      const isOwner = farm.owner.toString() === req.user!.id;
      const isAdmin = req.user!.role === 'admin';

      if (!isOwner && !isAdmin) {
        throw new AppError('Forbidden: only the farm owner or an administrator can delete this farm', 403, 'FORBIDDEN');
      }

      // Log farm deletion before deleting
      await AuditLog.create({
        actor: req.user!.id,
        action: 'farm_delete',
        entity: 'farm',
        entityId: farm.id,
        meta: { district: farm.district, upazila: farm.upazila, owner: farm.owner },
      });

      const adviceRecords = await AdviceRecord.find({ farm: farm.id }).select('_id').lean();
      const adviceIds = adviceRecords.map((record) => record._id);

      // Cascade delete related records, including feedback that references advice
      await Promise.all([
        RiskSnapshot.deleteMany({ farm: farm.id }),
        AdviceFeedback.deleteMany({ adviceRecord: { $in: adviceIds } }),
        AdviceRecord.deleteMany({ farm: farm.id }),
        BacktestRun.deleteMany({ farm: farm.id }),
        CropCareLog.deleteMany({ farm: farm.id }),
        // Previously orphaned: ledger, notes, messages, rotation.
        LedgerEntry.deleteMany({ farm: farm.id }),
        FarmerNote.deleteMany({ farm: farm.id }),
        OfficerNote.deleteMany({ farm: farm.id }),
        OfficerMessage.deleteMany({ farm: farm.id }),
        RotationEvaluation.deleteMany({ farm: farm.id }),
        RotationPlan.deleteMany({ farm: farm.id }),
        Farm.findByIdAndDelete(farm.id),
      ]);

      res.status(200).json({
        success: true,
        message: 'Farm and associated records successfully deleted',
      });
    } catch (error) {
      next(error);
    }
  },
);


// GET /api/farms/:id/anomalies — Round-3 track E anomaly detection.
// NDVI flags: deviation from the farm's own MODIS median (MAD modified
// z-score). Weather flags: recent 14-day NASA POWER means vs the same
// calendar window in the previous 3 years (climatology baseline).
// Too little real data on either side -> honest insufficient/unavailable
// state; nothing is ever fabricated. Same read-access rule as /:id/ndvi.
router.get(
  '/:id/anomalies',
  authenticate,
  roleGuard('farmer', 'officer', 'admin'),
  validateObjectId('id'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await Farm.findById(req.params.id);
      if (!farm) {
        throw new AppError('Farm not found', 404, 'NOT_FOUND');
      }
      assertFarmReadAccess(farm, req.user!);

      const coordinates = farm.location?.coordinates;
      const longitude = Array.isArray(coordinates) ? coordinates[0] : undefined;
      const latitude = Array.isArray(coordinates) ? coordinates[1] : undefined;
      const hasCoordinates =
        typeof latitude === 'number' &&
        typeof longitude === 'number' &&
        Number.isFinite(latitude) &&
        Number.isFinite(longitude) &&
        !(latitude === 0 && longitude === 0);

      if (!hasCoordinates) {
        res.status(200).json({
          success: true,
          data: {
            farmId: farm.id,
            available: false,
            reason: 'no_coordinates',
            ndvi: null,
            weather: null,
          },
        });
        return;
      }

      const summary = await getNdviSummary(latitude, longitude, { years: 1 });
      const ndvi = detectNdviAnomalies(summary.observations ?? []);

      // Weather deviation vs NASA POWER climatology. Recent window ends
      // 7 days ago (NASA POWER publication lag); baseline is the same
      // 14-day calendar window 1–3 years earlier, pooled.
      const iso = (d: Date) => d.toISOString().slice(0, 10);
      const recentEnd = new Date(Date.now() - 7 * 86_400_000);
      const recentStart = new Date(recentEnd.getTime() - 13 * 86_400_000);
      const shiftYears = (d: Date, years: number) => {
        const copy = new Date(d);
        copy.setUTCFullYear(copy.getUTCFullYear() - years);
        return copy;
      };
      const ranges = [
        { startDate: iso(recentStart), endDate: iso(recentEnd) },
        ...[1, 2, 3].map((years) => ({
          startDate: iso(shiftYears(recentStart, years)),
          endDate: iso(shiftYears(recentEnd, years)),
        })),
      ];
      const settled = await Promise.allSettled(
        ranges.map((range) =>
          getWeatherRange({ latitude, longitude, ...range }),
        ),
      );
      let weather: {
        status: 'ok' | 'unavailable';
        source: string;
        recentWindow: { startDate: string; endDate: string };
        baselineYears: number;
        deviations: ReturnType<typeof weatherDeviation>[];
      } = {
        status: 'unavailable',
        source: 'NASA POWER',
        recentWindow: ranges[0],
        baselineYears: 3,
        deviations: [],
      };
      if (settled[0].status === 'fulfilled') {
        const recentDays = settled[0].value.days;
        const baselineDays = settled
          .slice(1)
          .flatMap((result) => (result.status === 'fulfilled' ? result.value.days : []));
        const deviations = [
          weatherDeviation(
            'tempMax',
            recentDays.map((d) => d.tmax).filter((v): v is number => v !== null),
            baselineDays.map((d) => d.tmax).filter((v): v is number => v !== null),
          ),
          weatherDeviation(
            'precip',
            recentDays.map((d) => d.precipitation).filter((v): v is number => v !== null),
            baselineDays.map((d) => d.precipitation).filter((v): v is number => v !== null),
          ),
        ].filter((d) => d !== null);
        if (deviations.length > 0) {
          weather = { ...weather, status: 'ok', deviations };
        }
      }

      res.status(200).json({
        success: true,
        data: {
          farmId: farm.id,
          available: true,
          reason: null,
          ndvi: {
            ...ndvi,
            sourceName: summary.sourceName,
            sourceUrl: summary.sourceUrl,
          },
          weather,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

export const farmRoutes = router;


// Phase 2: archive a crop entry into cultivation history at season end.
router.post(
  '/:id/crops/:cropId/archive',
  authenticate,
  roleGuard('farmer', 'officer', 'admin'),
  validateObjectId('id'),
  validateObjectId('cropId'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const farm = await Farm.findById(req.params.id);
      if (!farm) {
        throw new AppError('Farm not found', 404, 'NOT_FOUND');
      }
      const isOwner = farm.owner.toString() === req.user!.id;
      const isAdmin = req.user!.role === 'admin';
      if (!isOwner && !isAdmin) {
        throw new AppError('Forbidden: only the farm owner or an administrator can archive this crop', 403, 'FORBIDDEN');
      }
      const entry = (farm.crops ?? []).find((crop) => crop._id?.toString() === req.params.cropId);
      if (!entry) {
        throw new AppError('Crop entry not found', 404, 'NOT_FOUND');
      }
      const planting = entry.plantingDate ? new Date(entry.plantingDate) : null;
      const harvestDate = new Date();
      // Season/year on the Asia/Dhaka calendar, not the server's (UTC).
      const dhakaParts = (d: Date) =>
        new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Dhaka', year: 'numeric', month: 'numeric',
        }).formatToParts(d);
      const month =
        Number(dhakaParts(planting ?? harvestDate).find((p) => p.type === 'month')?.value) - 1;
      const harvestYear = Number(
        dhakaParts(harvestDate).find((p) => p.type === 'year')?.value,
      );
      const season = month >= 2 && month <= 5 ? 'kharif1' : month >= 6 && month <= 9 ? 'kharif2' : 'rabi';
      farm.crops = (farm.crops ?? []).filter((crop) => crop._id?.toString() !== req.params.cropId);
      farm.cropHistory = [
        ...(farm.cropHistory ?? []),
        {
          name: entry.name,
          variety: entry.variety,
          areaValue: entry.areaValue,
          areaUnit: entry.areaUnit,
          plantingDate: entry.plantingDate,
          harvestDate,
          season,
          year: harvestYear,
        },
      ];
      await farm.save();
      await AuditLog.create({
        actor: req.user!.id,
        action: 'farm_crop_archive',
        entity: 'farm',
        entityId: farm.id,
        meta: { cropId: req.params.cropId, cropName: entry.name, season },
      });
      res.status(200).json({
        success: true,
        data: farm.toJSON(),
      });
    } catch (error) {
      next(error);
    }
  },
);
