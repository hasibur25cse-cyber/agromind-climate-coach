import { Router, Request, Response, NextFunction } from 'express';
import type { Types } from 'mongoose';
import type { RiskLevel, RiskType } from '@agromind/shared';
import { Farm } from '../models/Farm.js';
import { OfficerMessage } from '../models/OfficerMessage.js';
import { User } from '../models/User.js';
import { RiskSnapshot } from '../models/RiskSnapshot.js';
import { authenticate } from '../middleware/auth.js';
import { roleGuard } from '../middleware/roleGuard.js';
import { AppError } from '../middleware/AppError.js';
import { RISK_TYPES } from '../risk/engine.js';
import { districtMatchClauses, districtsMatch, resolveDistrict } from '../services/districtScope.js';
import { validateObjectId } from '../middleware/validateObjectId.js';
import { segmentFarms, type FarmFeatures } from '../services/insights.js';
import {
  aggregateDistricts,
  computeWeatherIndex,
  latestRiskFarmSets,
  programCounts,
  scopedFarms,
  snapshotRowsForFarms,
  WEATHER_INDEX_FORMULA,
  WEATHER_INDEX_THRESHOLDS,
} from '../services/analytics.js';
import { cacheGetJson, cacheSetJson } from '../services/cache.js';

const router = Router();

const LEVEL_RANK: Record<RiskLevel, number> = { unknown: 0, low: 1, moderate: 2, high: 3 };

interface LatestRisk {
  farmId: string;
  riskType: RiskType;
  level: RiskLevel;
  score: number | null;
  computedAt: Date;
  ruleId?: string;
}

async function latestRisksForFarms(farmIds: Types.ObjectId[]): Promise<LatestRisk[]> {
  if (farmIds.length === 0) return [];

  const rows = await RiskSnapshot.aggregate<{
    _id: { farm: Types.ObjectId; riskType: RiskType };
    level: RiskLevel;
    score: number | null;
    computedAt: Date;
    ruleId?: string;
  }>([
    { $match: { farm: { $in: farmIds } } },
    { $sort: { computedAt: -1 } },
    {
      $group: {
        _id: { farm: '$farm', riskType: '$riskType' },
        level: { $first: '$level' },
        score: { $first: '$score' },
        computedAt: { $first: '$computedAt' },
        ruleId: { $first: '$ruleId' },
      },
    },
  ]);

  return rows.map((row) => ({
    farmId: row._id.farm.toString(),
    riskType: row._id.riskType,
    level: row.level,
    score: row.score,
    computedAt: row.computedAt,
    ruleId: row.ruleId,
  }));
}

function groupByFarm(risks: LatestRisk[]): Map<string, LatestRisk[]> {
  const byFarm = new Map<string, LatestRisk[]>();
  for (const risk of risks) {
    const current = byFarm.get(risk.farmId) ?? [];
    current.push(risk);
    byFarm.set(risk.farmId, current);
  }
  return byFarm;
}

function highestLevel(levels: RiskLevel[]): RiskLevel {
  if (levels.length === 0) return 'unknown';
  return levels.reduce<RiskLevel>(
    (highest, level) => (LEVEL_RANK[level] > LEVEL_RANK[highest] ? level : highest),
    'unknown',
  );
}

function officerScope(req: Request, requestedDistrict?: string): Record<string, unknown> {
  if (req.user!.role === 'admin') {
    const clauses = districtMatchClauses(requestedDistrict);
    return clauses.length ? { $or: clauses } : {};
  }

  const ownDistrict = resolveDistrict(req.user!.district);
  const requested = resolveDistrict(requestedDistrict);

  if (requested && (!ownDistrict || !districtsMatch(requested.canonical, ownDistrict.canonical))) {
    throw new AppError('Officers may only request their own district', 403, 'FORBIDDEN');
  }

  const scope: Record<string, unknown>[] = [{ assignedOfficer: req.user!._id }];
  if (ownDistrict) scope.push(...districtMatchClauses(ownDistrict.canonical));

  return { $or: scope };
}

// GET /api/officer/message-threads — officer inbox: one entry per farm in
// the officer's scope that has a farmer ↔ officer message thread (Phase 4).
router.get(
  '/message-threads',
  authenticate,
  roleGuard('officer', 'admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const scope = officerScope(req);
      const farms = await Farm.find(scope).select('name district').limit(1000).lean();
      const farmById = new Map(farms.map((farm) => [String(farm._id), farm]));
      // One aggregation for counts + last message (was 2 queries per farm
      // over an arbitrary first-200 farm page, hiding other threads).
      const rows = await OfficerMessage.aggregate<{
        _id: unknown;
        messageCount: number;
        lastMessage: Record<string, unknown>;
      }>([
        { $match: { farm: { $in: farms.map((farm) => farm._id) } } },
        { $sort: { createdAt: 1 } },
        {
          $group: {
            _id: '$farm',
            messageCount: { $sum: 1 },
            lastMessage: { $last: '$$ROOT' },
          },
        },
        { $sort: { 'lastMessage.createdAt': -1 } },
        { $limit: 200 },
      ]);
      const threads = rows.flatMap((row) => {
        const farm = farmById.get(String(row._id));
        if (!farm) return [];
        const last = row.lastMessage as Record<string, unknown>;
        const { _id, __v, ...rest } = last;
        return [{
          farmId: String(farm._id),
          farmName: farm.name,
          district: farm.district,
          messageCount: row.messageCount,
          lastMessage: { ...rest, id: String(_id) },
        }];
      });

      res.status(200).json({ success: true, data: threads });
    } catch (error) {
      next(error);
    }
  },
  );

        
      router.get(
  '/farmers',
  authenticate,
  roleGuard('officer', 'admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const page = Math.min(100_000, Math.max(1, Math.floor(Number(req.query.page)) || 1));
      const limit = Math.min(100, Math.max(1, Math.floor(Number(req.query.limit)) || 20));
      const skip = (page - 1) * limit;
      const district = typeof req.query.district === 'string' ? req.query.district : undefined;

      const filter = officerScope(req, district);

      const [grouped, totalRows] = await Promise.all([
        Farm.aggregate<{
          _id: Types.ObjectId;
          farmCount: number;
          farmIds: Types.ObjectId[];
          districts: string[];
          upazilas: string[];
        }>([
          { $match: filter },
          {
            $group: {
              _id: '$owner',
              farmCount: { $sum: 1 },
              farmIds: { $push: '$_id' },
              districts: { $addToSet: '$district' },
              upazilas: { $addToSet: '$upazila' },
            },
          },
          { $sort: { _id: 1 } },
          { $skip: skip },
          { $limit: limit },
        ]),
        Farm.aggregate<{ total: number }>([
          { $match: filter },
          { $group: { _id: '$owner' } },
          { $count: 'total' },
        ]),
      ]);

      const total = totalRows[0]?.total ?? 0;
      const ownerIds = grouped.map((item) => item._id);
      const farmIds = grouped.flatMap((item) => item.farmIds);

      const [farmers, risks] = await Promise.all([
        User.find({ _id: { $in: ownerIds } }).select('name email phone district role language').lean(),
        latestRisksForFarms(farmIds),
      ]);

      const farmerById = new Map(farmers.map((farmer) => [farmer._id.toString(), farmer]));
      const risksByFarm = groupByFarm(risks);

      const data = grouped
        .map((group) => {
          const farmer = farmerById.get(group._id.toString());
          if (!farmer) return null;

          const alertFarmIds = new Set<string>();
          let highest: RiskLevel = 'unknown';
          for (const farmId of group.farmIds) {
            const farmRisks = risksByFarm.get(farmId.toString()) ?? [];
            const farmHighest = highestLevel(farmRisks.map((item) => item.level));
            if (farmHighest === 'moderate' || farmHighest === 'high') {
              alertFarmIds.add(farmId.toString());
            }
            if (LEVEL_RANK[farmHighest] > LEVEL_RANK[highest]) highest = farmHighest;
          }

          return {
            farmer: {
              id: farmer._id.toString(),
              name: farmer.name,
              email: farmer.email,
              phone: farmer.phone ?? null,
              district: farmer.district ?? null,
              language: farmer.language,
            },
            farmCount: group.farmCount,
            districts: group.districts,
            upazilas: group.upazilas,
            farmsWithActiveAlerts: alertFarmIds.size,
            highestRiskLevel: highest,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      res.status(200).json({
        success: true,
        data,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
          hasMore: skip + grouped.length < total,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/area-risk',
  authenticate,
  roleGuard('officer', 'admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const requestedDistrict =
        typeof req.query.district === 'string' && req.query.district ? req.query.district : undefined;
      const upazila =
        typeof req.query.upazila === 'string' && req.query.upazila ? req.query.upazila : undefined;

      let district: string | null;
      if (req.user!.role === 'admin') {
        district = resolveDistrict(requestedDistrict)?.canonical ?? null;
        if (!district && !upazila) {
          throw new AppError(
            'Admin area-risk requests require a district or upazila filter',
            400,
            'AREA_FILTER_REQUIRED',
          );
        }
      } else {
        const ownDistrict = resolveDistrict(req.user!.district);
        const requested = resolveDistrict(requestedDistrict);
        if (requested && (!ownDistrict || !districtsMatch(requested.canonical, ownDistrict.canonical))) {
          throw new AppError('Officers may only request their own district', 403, 'FORBIDDEN');
        }
        district = ownDistrict?.canonical ?? null;
      }

      const filter: Record<string, unknown> = {};
      if (district) {
        const clauses = districtMatchClauses(district);
        if (clauses.length) filter.$or = clauses;
      }
      if (upazila) filter.upazila = upazila;
      if (req.user!.role === 'officer' && !district) {
        filter.assignedOfficer = req.user!._id;
      }

      const farms = await Farm.find(filter).select('_id').lean();
      const farmIds = farms.map((farm) => farm._id);
      const risks = await latestRisksForFarms(farmIds);
      const risksByFarm = groupByFarm(risks);

      const counts: Record<RiskLevel, number> = { high: 0, moderate: 0, low: 0, unknown: 0 };
      const dominant = new Map<RiskType, number>();
      let farmsWithoutRiskData = 0;

      for (const farmId of farmIds) {
        const farmRisks = risksByFarm.get(farmId.toString()) ?? [];
        if (farmRisks.length === 0) farmsWithoutRiskData += 1;
        const farmLevel = highestLevel(farmRisks.map((item) => item.level));
        counts[farmLevel] += 1;

        for (const risk of farmRisks) {
          if (risk.level === 'moderate' || risk.level === 'high') {
            dominant.set(risk.riskType, (dominant.get(risk.riskType) ?? 0) + 1);
          }
        }
      }

      const dominantRisks = [...dominant.entries()]
        .map(([riskType, count]) => ({ riskType, count }))
        .sort((a, b) => b.count - a.count);

      res.status(200).json({
        success: true,
        data: {
          district,
          upazila: upazila ?? null,
          totalFarms: farmIds.length,
          farmsWithoutRiskData,
          evaluatedAt: new Date(),
          farmsAtRisk: counts,
          dominantRisks,
          riskTypes: RISK_TYPES,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/farm-risks',
  authenticate,
  roleGuard('officer', 'admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const district = typeof req.query.district === 'string' ? req.query.district : undefined;
      const upazila = typeof req.query.upazila === 'string' ? req.query.upazila : undefined;

      const filter = officerScope(req, district);
      if (upazila) filter.upazila = upazila;

      const farms = await Farm.find(filter)
        .select('name district upazila location crop owner assignedOfficer')
        .sort({ district: 1, upazila: 1, name: 1 })
        .limit(1000)
        .lean();

      const risks = await latestRisksForFarms(farms.map((farm) => farm._id));
      const risksByFarm = groupByFarm(risks);

      const data = farms.map((farm) => {
        const farmRisks = risksByFarm.get(farm._id.toString()) ?? [];
        const levels: Record<
          string,
          { level: RiskLevel; score: number | null; computedAt: Date | null; ruleId?: string }
        > = {};

        for (const riskType of RISK_TYPES) {
          const risk = farmRisks.find((item) => item.riskType === riskType);
          levels[riskType] = risk
            ? {
                level: risk.level,
                score: risk.score,
                computedAt: risk.computedAt,
                ruleId: risk.ruleId,
              }
            : { level: 'unknown', score: null, computedAt: null, ruleId: undefined };
        }

        return {
          farmId: farm._id.toString(),
          name: farm.name,
          district: farm.district,
          upazila: farm.upazila,
          coordinates: {
            longitude: farm.location?.coordinates?.[0] ?? null,
            latitude: farm.location?.coordinates?.[1] ?? null,
          },
          crop: farm.crop,
          highestRiskLevel: highestLevel(farmRisks.map((item) => item.level)),
          levels,
        };
      });

      res.status(200).json({
        success: true,
        data,
        meta: { count: data.length, limit: 1000, evaluatedAt: new Date() },
      });
    } catch (error) {
      next(error);
    }
  },
);


// GET /api/officer/segments — Round-3 track E clustering/segmentation.
// Real k-means (deterministic, TS) over farm features (log size, crop
// count, latest risk rank) for farms inside the officer's existing
// scope, plus plain counts by district / crop / risk level. Aggregate
// only: no farmer names, phones or other personal data leave this route.
router.get(
  '/segments',
  authenticate,
  roleGuard('officer', 'admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const district = typeof req.query.district === 'string' ? req.query.district : undefined;
      const scope = officerScope(req, district);
      const farms = await Farm.find(scope)
        .select('district crop crops sizeInDecimal')
        .limit(1000);
      const risks = await latestRisksForFarms(farms.map((farm) => farm._id));
      const riskRankByFarm = new Map<string, number>();
      for (const risk of risks) {
        const rank = LEVEL_RANK[risk.level];
        if (rank > (riskRankByFarm.get(risk.farmId) ?? 0)) {
          riskRankByFarm.set(risk.farmId, rank);
        }
      }
      const features: FarmFeatures[] = farms.map((farm) => ({
        district: farm.district,
        crop: farm.crop?.name ?? farm.crops?.[0]?.name ?? 'unknown',
        riskRank: riskRankByFarm.get(farm.id as string) ?? 0,
        sizeInDecimal: farm.sizeInDecimal ?? null,
        cropCount: farm.crops?.length ?? (farm.crop?.name ? 1 : 0),
      }));
      res.status(200).json({ success: true, data: segmentFarms(features) });
    } catch (error) {
      next(error);
    }
  },
);


// Round-4 Track B: officer/admin analytics + weather-index illustration.
// Both endpoints aggregate real stored records inside the caller's
// existing officer scope (admin: all, or ?district=), return counts
// only (no personal data), and are cached for 5 minutes through the
// existing Redis/memory cache (cache.ts) keyed per user + district so
// one officer's scope can never leak into another's response.
const ANALYTICS_CACHE_TTL_SECONDS = 300;

async function analyticsScope(req: Request) {
  const district = typeof req.query.district === 'string' ? req.query.district : undefined;
  const filter = officerScope(req, district); // throws 403 for other-district officers
  const farms = await scopedFarms(filter);
  const ownDistrict =
    req.user!.role === 'officer' ? (resolveDistrict(req.user!.district)?.canonical ?? null) : null;
  const requestedDistrict = resolveDistrict(district)?.canonical ?? null;
  const communityDistricts: string[] | null =
    req.user!.role === 'admin' && !requestedDistrict
      ? null
      : requestedDistrict
        ? [requestedDistrict]
        : ownDistrict
          ? [ownDistrict]
          : [...new Set(farms.map((farm) => farm.district))];
  return {
    farms,
    farmIds: farms.map((farm) => farm._id),
    scopeDistrict: requestedDistrict ?? ownDistrict,
    communityDistricts,
  };
}

router.get(
  '/analytics',
  authenticate,
  roleGuard('officer', 'admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const district = typeof req.query.district === 'string' ? req.query.district : undefined;
      // Validate scope before touching the cache (403 must not be cached).
      officerScope(req, district);
      const cacheKey = `officer-analytics:${req.user!.role}:${req.user!._id}:${resolveDistrict(district)?.canonical ?? resolveDistrict(req.user!.district)?.canonical ?? 'all'}`;
      const cached = await cacheGetJson<Record<string, unknown>>(cacheKey);
      if (cached) {
        res.status(200).json({ success: true, data: { ...cached, cached: true } });
        return;
      }
      const { farms, farmIds, scopeDistrict, communityDistricts } = await analyticsScope(req);
      const [{ highRiskFarmIds, farmsWithRiskData }, program] = await Promise.all([
        latestRiskFarmSets(farmIds),
        programCounts(farmIds, communityDistricts),
      ]);
      const districts = aggregateDistricts(
        farms.map((farm) => ({
          id: farm._id.toString(),
          district: farm.district,
          owner: farm.owner.toString(),
          cropNames: [farm.crop?.name ?? '', ...(farm.crops ?? []).map((crop) => crop.name)],
        })),
        highRiskFarmIds,
        farmsWithRiskData,
      );
      const data = {
        generatedAt: new Date().toISOString(),
        cached: false,
        scopeDistrict,
        totals: {
          farms: farms.length,
          farmers: new Set(farms.map((farm) => farm.owner.toString())).size,
          districts: districts.length,
          crops: new Set(farms.flatMap((farm) => [farm.crop?.name ?? '', ...(farm.crops ?? []).map((c) => c.name)]).filter(Boolean)).size,
          highRiskFarms: highRiskFarmIds.size,
          farmsWithRiskData: farmsWithRiskData.size,
        },
        districts,
        program,
        source: 'Live database aggregates (farms, latest risk snapshots, advice records, community posts/comments, officer messages)',
      };
      await cacheSetJson(cacheKey, data, ANALYTICS_CACHE_TTL_SECONDS);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  '/weather-index',
  authenticate,
  roleGuard('officer', 'admin'),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const district = typeof req.query.district === 'string' ? req.query.district : undefined;
      officerScope(req, district);
      const cacheKey = `officer-weather-index:${req.user!.role}:${req.user!._id}:${resolveDistrict(district)?.canonical ?? resolveDistrict(req.user!.district)?.canonical ?? 'all'}`;
      const cached = await cacheGetJson<Record<string, unknown>>(cacheKey);
      if (cached) {
        res.status(200).json({ success: true, data: { ...cached, cached: true } });
        return;
      }
      const { farms, scopeDistrict } = await analyticsScope(req);
      const { rows, truncated } = await snapshotRowsForFarms(farms);
      const districts = computeWeatherIndex(rows);
      const data = {
        generatedAt: new Date().toISOString(),
        cached: false,
        scopeDistrict,
        farmCount: farms.length,
        snapshotCount: rows.length,
        truncated,
        districts,
        thresholds: WEATHER_INDEX_THRESHOLDS,
        formula: WEATHER_INDEX_FORMULA,
        source: 'Stored risk snapshots computed from the NASA POWER pipeline (verified risk rules v1)',
        disclaimer:
          'Index illustration for programme discussion only — not an insurance product, premium or payout. ' +
          'No climatology baseline is stored, so no rainfall deficit/excess versus normal is claimed.',
      };
      await cacheSetJson(cacheKey, data, ANALYTICS_CACHE_TTL_SECONDS);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  },
);

export const officerRoutes = router;

// Phase 2: one-glance farm summary for officers (owner contact, crops,
// cultivation history and current risk) — same district/assignment scoping
// as the other officer handlers.
router.get(
  '/farms/:farmId/summary',
  authenticate,
  roleGuard('officer', 'admin'),
  validateObjectId('farmId'),
  async (req, res, next) => {
    try {
      const farm = await Farm.findById(req.params.farmId);
      if (!farm) throw new AppError('Farm not found', 404, 'NOT_FOUND');
      const userId = req.user!.id;
      if (
        req.user!.role !== 'admin' &&
        String(farm.assignedOfficer ?? '') !== userId &&
        !districtsMatch(farm.district, req.user!.district)
      ) {
        throw new AppError('You do not have access to this farm', 403, 'FORBIDDEN');
      }
      const owner = await User.findById(farm.owner).select('name email phone district language');
      const latest = await latestRisksForFarms([farm._id]);
      const levels: Record<string, string> = {};
      let highestRiskLevel: RiskLevel = 'unknown';
      let evaluatedAt: Date | null = null;
      for (const risk of latest) {
        levels[risk.riskType] = risk.level;
        if (LEVEL_RANK[risk.level] > LEVEL_RANK[highestRiskLevel]) highestRiskLevel = risk.level;
        if (!evaluatedAt || risk.computedAt > evaluatedAt) evaluatedAt = risk.computedAt;
      }
      res.json({
        success: true,
        data: {
          farm: farm.toJSON(),
          owner: owner
            ? {
                name: owner.name,
                email: owner.email,
                phone: owner.phone,
                district: owner.district,
                language: owner.language,
              }
            : null,
          contactName: farm.ownerName ?? owner?.name ?? null,
          contactPhone: farm.ownerPhone ?? owner?.phone ?? null,
          highestRiskLevel,
          levels,
          evaluatedAt,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);
