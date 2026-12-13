import type { Types } from 'mongoose';
import type { RiskLevel, RiskType } from '@agromind/shared';
import { Farm } from '../models/Farm.js';
import { RiskSnapshot } from '../models/RiskSnapshot.js';
import { AdviceRecord } from '../models/AdviceRecord.js';
import { CommunityPost } from '../models/CommunityPost.js';
import { CommunityComment } from '../models/CommunityComment.js';
import { OfficerMessage } from '../models/OfficerMessage.js';
import { districtFieldClauses, resolveDistrict } from './districtScope.js';

/** Canonical district for grouping: 'khulna'/'খুলনা'/'Bogra' rows merge. */
function canonicalDistrict(value: string): string {
  return resolveDistrict(value)?.canonical ?? value;
}

/**
 * Round-4 Track B — officer/admin analytics + weather-index illustration.
 *
 * Everything here aggregates REAL stored records only (farms, risk
 * snapshots computed from the NASA POWER pipeline, advice records,
 * community posts/comments, officer messages). No invented series, no
 * personal data (counts only), honest empty states (zeroes / null index).
 *
 * Weather index: a transparent, deterministic trigger-rate index over
 * the stored risk snapshots. A "trigger" is an assessed snapshot whose
 * level is moderate/high under the already-verified risk rules
 * (riskRules.v1.json): heavy rain >= 23 mm/day (BMD), heat >= 33.7 C at
 * rice flowering, dry spell >= 15 days (WMO), cold wave <= 10 C (BMD).
 * Repeated recomputations of the same farm+riskType+dataThrough day are
 * de-duplicated (latest wins) so refresh spam cannot inflate the index.
 *
 *   perilRate  = triggers / assessed snapshots for that peril
 *   indexScore = round(100 * mean of the peril rates that have data)
 *
 * This is an index ILLUSTRATION for programme discussion — not an
 * insurance product, premium, or payout calculation. There is no
 * climatology baseline in storage, so no rainfall deficit/excess versus
 * normal is claimed; only observed stored rainfall is reported.
 */

export const WEATHER_INDEX_THRESHOLDS = {
  heavyRainMmPerDay: 23,
  heatC: 33.7,
  drySpellDays: 15,
  coldWaveC: 10,
} as const;

export const WEATHER_INDEX_FORMULA =
  'indexScore = round(100 x mean over perils with data of (moderate+high assessed snapshots / assessed snapshots)), ' +
  'de-duplicated by farm + riskType + dataThrough day';

const PERILS: RiskType[] = ['heat', 'heavy_rain', 'drought', 'cold_wave'];

export interface SnapshotRow {
  farmId: string;
  district: string;
  riskType: RiskType;
  level: RiskLevel;
  computedAt: Date;
  inputs?: Record<string, unknown> | null;
}

export interface PerilIndex {
  assessed: number;
  triggers: number;
  triggerRatePct: number | null;
}

export interface DistrictWeatherIndex {
  district: string;
  farmCount: number;
  /** De-duplicated farm+riskType+day observations used. */
  observations: number;
  periodStart: string | null;
  periodEnd: string | null;
  perils: Record<RiskType, PerilIndex>;
  /** 0-100, or null when nothing was assessed (honest empty state). */
  indexScore: number | null;
  /** Observed stored NASA POWER values (de-duplicated farm-days). */
  avgRainfall7dMm: number | null;
  maxRainfall7dMm: number | null;
  avgTmaxC: number | null;
  maxConsecutiveDryDays: number | null;
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function dayKey(row: SnapshotRow): string {
  const through = row.inputs?.dataThrough;
  if (typeof through === 'string' && through) return through;
  return row.computedAt.toISOString().slice(0, 10);
}

/** Pure index computation (unit-tested without a database). */
export function computeWeatherIndex(rows: SnapshotRow[]): DistrictWeatherIndex[] {
  // De-duplicate recomputations: latest computedAt wins per farm+peril+day.
  const deduped = new Map<string, SnapshotRow>();
  for (const row of rows) {
    const key = `${row.farmId}|${row.riskType}|${dayKey(row)}`;
    const existing = deduped.get(key);
    if (!existing || row.computedAt >= existing.computedAt) deduped.set(key, row);
  }

  const byDistrict = new Map<string, SnapshotRow[]>();
  for (const row of deduped.values()) {
    const key = canonicalDistrict(row.district);
    const list = byDistrict.get(key) ?? [];
    list.push(row);
    byDistrict.set(key, list);
  }

  const result: DistrictWeatherIndex[] = [];
  for (const [district, list] of byDistrict) {
    const perils = {} as Record<RiskType, PerilIndex>;
    for (const peril of PERILS) {
      const assessedRows = list.filter((r) => r.riskType === peril && r.level !== 'unknown');
      const triggers = assessedRows.filter(
        (r) => r.level === 'moderate' || r.level === 'high',
      ).length;
      perils[peril] = {
        assessed: assessedRows.length,
        triggers,
        triggerRatePct:
          assessedRows.length === 0 ? null : round1((triggers / assessedRows.length) * 100),
      };
    }
    const rates = PERILS.map((p) => perils[p].triggerRatePct).filter(
      (v): v is number => v !== null,
    );
    const indexScore =
      rates.length === 0 ? null : Math.round(rates.reduce((s, v) => s + v, 0) / rates.length);

    // Rainfall/tmax are stored identically on every peril snapshot of a
    // farm-day, so average over distinct farm-days, not snapshots.
    const farmDays = new Map<string, SnapshotRow>();
    for (const row of list) {
      const key = `${row.farmId}|${dayKey(row)}`;
      if (!farmDays.has(key)) farmDays.set(key, row);
    }
    const rainfall = [...farmDays.values()]
      .map((r) => num(r.inputs?.rainfall7dMm))
      .filter((v): v is number => v !== null);
    const tmax = [...farmDays.values()]
      .map((r) => num(r.inputs?.tmax))
      .filter((v): v is number => v !== null);
    const dryDays = list
      .map((r) => num(r.inputs?.consecutiveDryDays))
      .filter((v): v is number => v !== null);
    const days = list.map((r) => dayKey(r)).sort();

    result.push({
      district,
      farmCount: new Set(list.map((r) => r.farmId)).size,
      observations: list.length,
      periodStart: days[0] ?? null,
      periodEnd: days[days.length - 1] ?? null,
      perils,
      indexScore,
      avgRainfall7dMm:
        rainfall.length === 0 ? null : round1(rainfall.reduce((s, v) => s + v, 0) / rainfall.length),
      maxRainfall7dMm: rainfall.length === 0 ? null : round1(Math.max(...rainfall)),
      avgTmaxC: tmax.length === 0 ? null : round1(tmax.reduce((s, v) => s + v, 0) / tmax.length),
      maxConsecutiveDryDays: dryDays.length === 0 ? null : Math.max(...dryDays),
    });
  }

  return result.sort(
    (a, b) => (b.indexScore ?? -1) - (a.indexScore ?? -1) || a.district.localeCompare(b.district),
  );
}

export interface DistrictAnalytics {
  district: string;
  farms: number;
  farmers: number;
  /** Distinct crop names recorded on farms in the district. */
  crops: number;
  topCrops: Array<{ crop: string; farms: number }>;
  /** Farms whose latest snapshot for any peril is high. */
  highRiskFarms: number;
  farmsWithRiskData: number;
}

export interface FarmRow {
  id: string;
  district: string;
  owner: string;
  cropNames: string[];
}

/** Pure district aggregation (unit-tested without a database). */
export function aggregateDistricts(
  farms: FarmRow[],
  highRiskFarmIds: Set<string>,
  farmsWithRiskData: Set<string>,
): DistrictAnalytics[] {
  const byDistrict = new Map<string, FarmRow[]>();
  for (const farm of farms) {
    const key = canonicalDistrict(farm.district);
    const list = byDistrict.get(key) ?? [];
    list.push(farm);
    byDistrict.set(key, list);
  }
  return [...byDistrict.entries()]
    .map(([district, list]) => {
      const cropFarms = new Map<string, number>();
      for (const farm of list) {
        for (const crop of new Set(farm.cropNames.filter(Boolean))) {
          cropFarms.set(crop, (cropFarms.get(crop) ?? 0) + 1);
        }
      }
      return {
        district,
        farms: list.length,
        farmers: new Set(list.map((f) => f.owner)).size,
        crops: cropFarms.size,
        topCrops: [...cropFarms.entries()]
          .map(([crop, count]) => ({ crop, farms: count }))
          .sort((a, b) => b.farms - a.farms || a.crop.localeCompare(b.crop))
          .slice(0, 5),
        highRiskFarms: list.filter((f) => highRiskFarmIds.has(f.id)).length,
        farmsWithRiskData: list.filter((f) => farmsWithRiskData.has(f.id)).length,
      };
    })
    .sort((a, b) => b.farms - a.farms || a.district.localeCompare(b.district));
}

/** Latest level per farm+peril -> high-risk farm ids + farms with any data. */
export async function latestRiskFarmSets(farmIds: Types.ObjectId[]): Promise<{
  highRiskFarmIds: Set<string>;
  farmsWithRiskData: Set<string>;
}> {
  const highRiskFarmIds = new Set<string>();
  const farmsWithRiskData = new Set<string>();
  if (farmIds.length === 0) return { highRiskFarmIds, farmsWithRiskData };
  const rows = await RiskSnapshot.aggregate<{
    _id: { farm: Types.ObjectId; riskType: RiskType };
    level: RiskLevel;
  }>([
    { $match: { farm: { $in: farmIds } } },
    { $sort: { computedAt: -1 } },
    { $group: { _id: { farm: '$farm', riskType: '$riskType' }, level: { $first: '$level' } } },
  ]);
  for (const row of rows) {
    farmsWithRiskData.add(row._id.farm.toString());
    if (row.level === 'high') highRiskFarmIds.add(row._id.farm.toString());
  }
  return { highRiskFarmIds, farmsWithRiskData };
}

export interface ProgramCounts {
  adviceGiven: number;
  adviceEscalated: number;
  communityPosts: number;
  officerAdvicePosts: number;
  communityComments: number;
  officerReplies: number;
  farmerMessages: number;
}

/**
 * Programme-monitoring counts from real models. Advice/messages are
 * scoped to the given farms; community content is scoped to the given
 * districts (null = all districts, admin-wide view).
 */
export async function programCounts(
  farmIds: Types.ObjectId[],
  districts: string[] | null,
): Promise<ProgramCounts> {
  const communityFilter: Record<string, unknown> =
    districts === null
      ? {}
      : districts.length === 0
        ? { _id: null } // scoped to nothing: honest zeroes, never global counts
        : {
            // Normalised spelling variants, not exact $in: legacy rows may
            // carry Bangla/alias district spellings (fixes #20/#24).
            $or: districts.flatMap((d) => [
              ...districtFieldClauses('district', d),
              ...districtFieldClauses('authorDistrict', d),
            ]),
          };
  const [adviceGiven, adviceEscalated, communityPosts, officerAdvicePosts, officerReplies, farmerMessages] =
    await Promise.all([
      AdviceRecord.countDocuments({ farm: { $in: farmIds } }),
      AdviceRecord.countDocuments({ farm: { $in: farmIds }, escalatedToOfficer: true }),
      CommunityPost.countDocuments(communityFilter),
      CommunityPost.countDocuments({ ...communityFilter, section: 'officer-advice' }),
      OfficerMessage.countDocuments({ farm: { $in: farmIds }, senderRole: 'officer' }),
      OfficerMessage.countDocuments({ farm: { $in: farmIds }, senderRole: 'farmer' }),
    ]);
  // Comments have no district of their own: count those on scoped posts.
  let communityComments = 0;
  if (districts === null) {
    communityComments = await CommunityComment.countDocuments({});
  } else if (districts.length > 0) {
    const postIds = await CommunityPost.find(communityFilter).select('_id').lean();
    communityComments = await CommunityComment.countDocuments({
      post: { $in: postIds.map((p) => p._id) },
    });
  }
  return {
    adviceGiven,
    adviceEscalated,
    communityPosts,
    officerAdvicePosts,
    communityComments,
    officerReplies,
    farmerMessages,
  };
}

/** Snapshot rows for the weather index, joined to each farm's district. */
export async function snapshotRowsForFarms(
  farms: Array<{ _id: Types.ObjectId; district: string }>,
  limit = 20000,
): Promise<{ rows: SnapshotRow[]; truncated: boolean }> {
  if (farms.length === 0) return { rows: [], truncated: false };
  const districtByFarm = new Map(farms.map((f) => [f._id.toString(), f.district]));
  const snapshots = await RiskSnapshot.find({ farm: { $in: farms.map((f) => f._id) } })
    .select('farm riskType level computedAt inputs')
    .sort({ computedAt: -1 })
    .limit(limit + 1)
    .lean();
  const truncated = snapshots.length > limit;
  const rows = snapshots.slice(0, limit).map((s) => ({
    farmId: s.farm.toString(),
    district: districtByFarm.get(s.farm.toString()) ?? 'unknown',
    riskType: s.riskType,
    level: s.level,
    computedAt: new Date(s.computedAt),
    inputs: (s.inputs ?? null) as Record<string, unknown> | null,
  }));
  return { rows, truncated };
}

export async function scopedFarms(filter: Record<string, unknown>) {
  return Farm.find(filter).select('district owner crop.name crops.name').lean();
}
