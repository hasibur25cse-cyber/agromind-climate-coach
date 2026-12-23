import fs from 'node:fs';
import { logger } from '../config/logger.js';
import { AuditLog } from '../models/AuditLog.js';
import { Farm, type IFarmDocument } from '../models/Farm.js';
import { RiskSnapshot } from '../models/RiskSnapshot.js';
import { evaluateLatestRisks } from '../risk/engine.js';
import { MARKET_SNAPSHOT_RETRIEVED_AT, listMarketCrops } from '../data/marketData.js';
import { addDays, getWeatherRange, toIsoDate } from './nasaPower.js';
import { sendPushToUser, type PushSendResult } from './push.js';
import { createNotification } from './notifications.js';
import { appendEvalLog } from './evalLog.js';
import { parseYamlSubset, stringifyYamlSubset, type YamlMap } from './formats.js';

/**
 * In-server automated flows (Round-3 track D; docs/pipelines.md).
 *
 * Env-gated and OFF by default: nothing runs unless SCHEDULER_ENABLED=true.
 * Two jobs, both honest by construction:
 * (a) risk-alert — periodically recomputes each farm's climate risk from
 *     the NASA POWER pipeline and push-notifies the owner on HIGH risk,
 *     with per-farm+riskType cooldown/dedupe and an audit trail.
 * (b) market-check — records "board check due" in the audit log with the
 *     current dated snapshot's provenance. It NEVER edits prices: market
 *     data is a dated DAM/TCB snapshot and only a human-approved refresh
 *     may change it.
 *
 * Schedules are 5-field cron expressions (minute hour day-of-month month
 * day-of-week) evaluated in Asia/Dhaka, configured by env or by a YAML
 * config file (SCHEDULER_CONFIG_PATH, subset documented in
 * docs/formats.md). Env values win over the file.
 */

export interface SchedulerConfig {
  enabled: boolean;
  timezone: string;
  riskCron: string;
  marketCron: string;
  /** Hours before the same farm+riskType may alert again. */
  riskCooldownHours: number;
  /** Safety cap on farms checked per risk run. */
  maxFarmsPerRun: number;
}

export const DEFAULT_SCHEDULER_CONFIG: SchedulerConfig = {
  enabled: false,
  timezone: 'Asia/Dhaka',
  riskCron: '0 6 * * *',
  marketCron: '30 9 * * 1',
  riskCooldownHours: 24,
  maxFarmsPerRun: 500,
};

function envFlag(value: string | undefined): boolean {
  return value?.trim().toLowerCase() === 'true' || value?.trim() === '1';
}

/** Scheduler config as a YAML-ready map (export endpoint + docs). No secrets. */
export function schedulerConfigToYamlMap(config: SchedulerConfig): YamlMap {
  return {
    scheduler: {
      enabled: config.enabled,
      timezone: config.timezone,
      riskCooldownHours: config.riskCooldownHours,
      maxFarmsPerRun: config.maxFarmsPerRun,
      jobs: {
        riskAlert: { cron: config.riskCron },
        marketCheck: { cron: config.marketCron },
      },
    },
  };
}

export function schedulerConfigToYaml(config: SchedulerConfig): string {
  return stringifyYamlSubset(schedulerConfigToYamlMap(config));
}

/** Validate + extract a SchedulerConfig from parsed YAML (partial allowed). */
export function schedulerConfigFromYamlMap(
  map: YamlMap,
  base: SchedulerConfig = DEFAULT_SCHEDULER_CONFIG,
): SchedulerConfig {
  const section = map.scheduler;
  if (!section || typeof section !== 'object') {
    throw new Error('YAML config must contain a top-level "scheduler:" map');
  }
  const config: SchedulerConfig = { ...base };
  if (typeof section.enabled === 'boolean') config.enabled = section.enabled;
  if (typeof section.timezone === 'string' && section.timezone) config.timezone = section.timezone;
  if (typeof section.riskCooldownHours === 'number' && section.riskCooldownHours >= 0) {
    config.riskCooldownHours = section.riskCooldownHours;
  }
  if (typeof section.maxFarmsPerRun === 'number' && section.maxFarmsPerRun > 0) {
    config.maxFarmsPerRun = Math.floor(section.maxFarmsPerRun);
  }
  const jobs = section.jobs;
  if (jobs && typeof jobs === 'object') {
    const risk = jobs.riskAlert;
    const market = jobs.marketCheck;
    if (risk && typeof risk === 'object' && typeof risk.cron === 'string') config.riskCron = risk.cron;
    if (market && typeof market === 'object' && typeof market.cron === 'string') {
      config.marketCron = market.cron;
    }
  }
  parseCron(config.riskCron);
  parseCron(config.marketCron);
  return config;
}

export function loadSchedulerConfig(env: NodeJS.ProcessEnv = process.env): SchedulerConfig {
  let config: SchedulerConfig = { ...DEFAULT_SCHEDULER_CONFIG };
  const configPath = env.SCHEDULER_CONFIG_PATH?.trim();
  if (configPath) {
    try {
      config = schedulerConfigFromYamlMap(parseYamlSubset(fs.readFileSync(configPath, 'utf8')), config);
    } catch (error) {
      // A broken optional config must never crash boot or silently enable
      // jobs: fall back to defaults (disabled) and say so in the log.
      logger.warn({ err: error, configPath }, 'Scheduler YAML config unreadable; using defaults');
      config = { ...DEFAULT_SCHEDULER_CONFIG };
    }
  }
  if (env.SCHEDULER_ENABLED !== undefined) config.enabled = envFlag(env.SCHEDULER_ENABLED);
  if (env.SCHEDULER_TIMEZONE?.trim()) config.timezone = env.SCHEDULER_TIMEZONE.trim();
  if (env.SCHEDULER_RISK_CRON?.trim()) config.riskCron = env.SCHEDULER_RISK_CRON.trim();
  if (env.SCHEDULER_MARKET_CRON?.trim()) config.marketCron = env.SCHEDULER_MARKET_CRON.trim();
  const cooldown = env.SCHEDULER_RISK_COOLDOWN_HOURS?.trim() ? Number(env.SCHEDULER_RISK_COOLDOWN_HOURS) : NaN;
  if (Number.isFinite(cooldown) && cooldown >= 0) config.riskCooldownHours = cooldown;
  return config;
}

// --- Cron (5-field subset: *, lists, ranges, steps) -----------------------

export interface CronSchedule {
  minute: Set<number>;
  hour: Set<number>;
  dayOfMonth: Set<number>;
  month: Set<number>;
  dayOfWeek: Set<number>;
  dayOfMonthRestricted: boolean;
  dayOfWeekRestricted: boolean;
}

function parseCronField(field: string, min: number, max: number, label: string): Set<number> {
  const values = new Set<number>();
  for (const part of field.split(',')) {
    const [rangePart, stepPart, ...rest] = part.split('/');
    if (rest.length > 0 || !rangePart) throw new Error(`Invalid cron ${label} field: "${field}"`);
    const step = stepPart === undefined ? 1 : Number(stepPart);
    if (!Number.isInteger(step) || step <= 0) throw new Error(`Invalid cron ${label} step: "${field}"`);
    let start: number;
    let end: number;
    if (rangePart === '*') {
      start = min;
      end = max;
    } else if (rangePart.includes('-')) {
      const [a, b] = rangePart.split('-').map(Number);
      start = a;
      end = b;
    } else {
      start = Number(rangePart);
      end = stepPart === undefined ? start : max;
    }
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < min ||
      end > max ||
      start > end
    ) {
      throw new Error(`Invalid cron ${label} field: "${field}" (allowed ${min}-${max})`);
    }
    for (let value = start; value <= end; value += step) values.add(value);
  }
  if (values.size === 0) throw new Error(`Invalid cron ${label} field: "${field}"`);
  return values;
}

export function parseCron(expression: string): CronSchedule {
  const fields = expression.trim().split(/\s+/);
  if (fields.length !== 5) {
    throw new Error(`Cron expression must have 5 fields: "${expression}"`);
  }
  const dayOfWeek = parseCronField(fields[4], 0, 7, 'day-of-week');
  if (dayOfWeek.has(7)) {
    dayOfWeek.delete(7);
    dayOfWeek.add(0);
  }
  return {
    minute: parseCronField(fields[0], 0, 59, 'minute'),
    hour: parseCronField(fields[1], 0, 23, 'hour'),
    dayOfMonth: parseCronField(fields[2], 1, 31, 'day-of-month'),
    month: parseCronField(fields[3], 1, 12, 'month'),
    dayOfWeek,
    dayOfMonthRestricted: fields[2] !== '*',
    dayOfWeekRestricted: fields[4] !== '*',
  };
}

interface ZonedParts {
  minute: number;
  hour: number;
  day: number;
  month: number;
  year: number;
  weekday: number;
}

function zonedParts(date: Date, timezone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    minute: 'numeric',
    hour: 'numeric',
    hourCycle: 'h23',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    weekday: 'short',
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const weekdays: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    minute: Number(get('minute')),
    hour: Number(get('hour')) % 24,
    day: Number(get('day')),
    month: Number(get('month')),
    year: Number(get('year')),
    weekday: weekdays[get('weekday')] ?? 0,
  };
}

/** Calendar date (YYYY-MM-DD) of `date` in `timezone` — e.g. the Dhaka date. */
export function zonedDateString(date: Date, timezone = 'Asia/Dhaka'): string {
  const parts = zonedParts(date, timezone);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

/**
 * UTC instants bounding the calendar day containing `date` in `timezone`.
 * Used to ask "did a scheduler_risk_run audit entry land today (Dhaka)?"
 * regardless of the server's own timezone.
 */
export function zonedDayRangeUtc(
  date: Date,
  timezone = 'Asia/Dhaka',
): { start: Date; end: Date; date: string } {
  const parts = zonedParts(date, timezone);
  // Offset of the zone at midday of that calendar date (stable even if a
  // zone ever observes DST; Asia/Dhaka is a fixed UTC+6).
  const middayUtc = Date.UTC(parts.year, parts.month - 1, parts.day, 12);
  const middayParts = zonedParts(new Date(middayUtc), timezone);
  const middayAsUtc = Date.UTC(
    middayParts.year,
    middayParts.month - 1,
    middayParts.day,
    middayParts.hour,
    middayParts.minute,
  );
  const offsetMs = middayAsUtc - middayUtc;
  const startMs = Date.UTC(parts.year, parts.month - 1, parts.day) - offsetMs;
  return {
    start: new Date(startMs),
    end: new Date(startMs + 24 * 60 * 60 * 1000),
    date: zonedDateString(date, timezone),
  };
}

/** Standard cron day rule: when both dom and dow are restricted, either matches. */
export function cronMatches(schedule: CronSchedule, date: Date, timezone = 'Asia/Dhaka'): boolean {
  const parts = zonedParts(date, timezone);
  if (!schedule.minute.has(parts.minute)) return false;
  if (!schedule.hour.has(parts.hour)) return false;
  if (!schedule.month.has(parts.month)) return false;
  const domMatch = schedule.dayOfMonth.has(parts.day);
  const dowMatch = schedule.dayOfWeek.has(parts.weekday);
  if (schedule.dayOfMonthRestricted && schedule.dayOfWeekRestricted) return domMatch || dowMatch;
  if (schedule.dayOfMonthRestricted) return domMatch;
  if (schedule.dayOfWeekRestricted) return dowMatch;
  return true;
}

/**
 * Catch-up-on-boot due check: the schedule applies today (month / day rules)
 * and today's earliest scheduled time (06:00 Asia/Dhaka by default) has
 * already passed. A free-tier host that sleeps through 06:00 and wakes at
 * 09:00 would otherwise skip the whole day's risk run, because tick() only
 * fires inside the exact matching minute.
 */
export function catchUpDue(schedule: CronSchedule, date: Date, timezone = 'Asia/Dhaka'): boolean {
  const parts = zonedParts(date, timezone);
  if (!schedule.month.has(parts.month)) return false;
  const domMatch = schedule.dayOfMonth.has(parts.day);
  const dowMatch = schedule.dayOfWeek.has(parts.weekday);
  if (schedule.dayOfMonthRestricted && schedule.dayOfWeekRestricted) {
    if (!domMatch && !dowMatch) return false;
  } else if (schedule.dayOfMonthRestricted && !domMatch) {
    return false;
  } else if (schedule.dayOfWeekRestricted && !dowMatch) {
    return false;
  }
  const earliestHour = Math.min(...schedule.hour);
  const earliestMinute = Math.min(...schedule.minute);
  return parts.hour * 60 + parts.minute >= earliestHour * 60 + earliestMinute;
}

// --- Jobs ------------------------------------------------------------------

export interface RiskAlertFarm {
  id: string;
  ownerId: string;
  name: string;
}

export interface RiskAssessmentSummary {
  riskType: string;
  level: string;
  explanation: string;
}

export interface RiskAlertJobDeps {
  listFarms: (limit: number) => Promise<RiskAlertFarm[]>;
  refreshFarmRisk: (farm: RiskAlertFarm) => Promise<RiskAssessmentSummary[]>;
  /** True when this farm+riskType already alerted inside the cooldown. */
  recentlyAlerted: (farmId: string, riskType: string, since: Date) => Promise<boolean>;
  sendPush: (userId: string, payload: { title: string; body: string; url: string; tag: string }) => Promise<PushSendResult>;
  /** Persist the alert to the in-app bell. Optional so injected test
   * deps stay DB-free; production wiring supplies it. Never throws. */
  persistNotification?: (input: {
    userId: string;
    title: string;
    body: string;
    link: string;
  }) => Promise<void>;
  audit: (action: string, entityId: string | undefined, meta: Record<string, unknown>) => Promise<void>;
  now?: () => Date;
}

export interface RiskAlertJobResult {
  farmsChecked: number;
  farmsFailed: number;
  highRisks: number;
  alertsSent: number;
  alertsSuppressedByCooldown: number;
  truncated: boolean;
}

const RISK_LABEL_BN: Record<string, string> = {
  heat: 'তাপপ্রবাহ',
  heavy_rain: 'ভারী বৃষ্টি',
  drought: 'খরা',
  cold_wave: 'শৈত্যপ্রবাহ',
};

export async function runRiskAlertJob(
  config: SchedulerConfig,
  deps: RiskAlertJobDeps,
  trigger: 'scheduled' | 'catchup' = 'scheduled',
): Promise<RiskAlertJobResult> {
  const now = deps.now?.() ?? new Date();
  const cooldownSince = new Date(now.getTime() - config.riskCooldownHours * 60 * 60 * 1000);
  const result: RiskAlertJobResult = {
    farmsChecked: 0,
    farmsFailed: 0,
    highRisks: 0,
    alertsSent: 0,
    alertsSuppressedByCooldown: 0,
    truncated: false,
  };

  // Fetch one extra farm so truncation is visible in runMeta instead of
  // silently skipping every farm past the cap.
  const fetched = await deps.listFarms(config.maxFarmsPerRun + 1);
  result.truncated = fetched.length > config.maxFarmsPerRun;
  if (result.truncated) {
    logger.warn({ maxFarmsPerRun: config.maxFarmsPerRun }, 'Scheduler farm cap reached; remaining farms not checked this run');
  }
  const farms = fetched.slice(0, config.maxFarmsPerRun);
  for (const farm of farms) {
    let assessments: RiskAssessmentSummary[];
    try {
      assessments = await deps.refreshFarmRisk(farm);
      result.farmsChecked += 1;
    } catch (error) {
      result.farmsFailed += 1;
      logger.warn({ err: error, farmId: farm.id }, 'Scheduled risk refresh failed for farm');
      continue;
    }
    for (const assessment of assessments) {
      if (assessment.level !== 'high') continue;
      result.highRisks += 1;
      if (await deps.recentlyAlerted(farm.id, assessment.riskType, cooldownSince)) {
        result.alertsSuppressedByCooldown += 1;
        continue;
      }
      const label = RISK_LABEL_BN[assessment.riskType] ?? assessment.riskType;
      const alertTitle = `উচ্চ ঝুঁকির সতর্কতা — ${farm.name}`;
      const alertBody = `${label}: ${assessment.explanation}`.slice(0, 240);
      const alertUrl = `/app/farms/${farm.id}?tab=risk`;
      const push = await deps.sendPush(farm.ownerId, {
        title: alertTitle,
        body: alertBody,
        url: alertUrl,
        tag: `risk-alert-${farm.id}-${assessment.riskType}`,
      });
      // Same alert in the navbar bell (best-effort; createNotification
      // never throws, and the optional dep keeps unit tests DB-free).
      await deps.persistNotification?.({
        userId: farm.ownerId,
        title: alertTitle,
        body: alertBody,
        link: alertUrl,
      });
      result.alertsSent += 1;
      await deps.audit('scheduler_risk_alert', farm.id, {
        riskType: assessment.riskType,
        level: assessment.level,
        pushConfigured: push.configured,
        pushSent: push.sent,
        cooldownHours: config.riskCooldownHours,
      });
    }
  }

  // This audit entry is also the catch-up dedupe marker: on boot/tick the
  // scheduler checks for a 'scheduler_risk_run' entry dated today
  // (Asia/Dhaka) before deciding a missed 06:00 run must be caught up.
  const runMeta = { ...result, trigger, runDate: zonedDateString(now, config.timezone) };
  await deps.audit('scheduler_risk_run', undefined, runMeta);
  await appendEvalLog({ event: 'scheduler_risk_run', ...runMeta });
  return result;
}

export interface MarketCheckJobDeps {
  audit: (action: string, entityId: string | undefined, meta: Record<string, unknown>) => Promise<void>;
  now?: () => Date;
}

export interface MarketCheckJobResult {
  status: 'board_check_due';
  snapshotRetrievedAt: string;
  pricedCrops: number;
  latestPriceDates: string[];
  /** Always null: this job never computes or applies a price diff. */
  diff: null;
  requiresHumanApproval: true;
}

/**
 * Market-refresh skeleton: records that a DAM/TCB board check is due, with
 * the current snapshot's provenance. It deliberately does NOT fetch boards,
 * compute diffs, or edit prices — the dated snapshot only changes through
 * the human-approved weekly refresh (docs/pipelines.md).
 */
export async function runMarketCheckJob(deps: MarketCheckJobDeps): Promise<MarketCheckJobResult> {
  const summaries = listMarketCrops();
  const priced = summaries.filter((crop) => crop.latestPrice !== null);
  const latestPriceDates = [...new Set(priced.map((crop) => crop.latestPrice!.priceDate))].sort();
  const result: MarketCheckJobResult = {
    status: 'board_check_due',
    snapshotRetrievedAt: MARKET_SNAPSHOT_RETRIEVED_AT,
    pricedCrops: priced.length,
    latestPriceDates,
    diff: null,
    requiresHumanApproval: true,
  };
  await deps.audit('market_board_check_due', undefined, {
    ...result,
    checkedAt: (deps.now?.() ?? new Date()).toISOString(),
    note: 'Scheduled reminder only. Prices are a dated DAM/TCB snapshot; no prices were changed. A human must verify the boards and approve any update.',
  });
  await appendEvalLog({ event: 'market_board_check_due', ...result });
  return result;
}

// --- Default (production) wiring -------------------------------------------

async function auditToDb(
  action: string,
  entityId: string | undefined,
  meta: Record<string, unknown>,
): Promise<void> {
  await AuditLog.create({ actor: 'system', action, entity: 'scheduler', entityId, meta });
}

const RISK_WINDOW_DAYS = 45;

async function refreshFarmRiskFromWeather(farm: RiskAlertFarm): Promise<RiskAssessmentSummary[]> {
  const doc = (await Farm.findById(farm.id)) as IFarmDocument | null;
  if (!doc) throw new Error(`Farm ${farm.id} not found`);
  const endDate = toIsoDate(new Date());
  const weather = await getWeatherRange({
    latitude: doc.location.coordinates[1],
    longitude: doc.location.coordinates[0],
    startDate: addDays(endDate, -(RISK_WINDOW_DAYS - 1)),
    endDate,
    forceRefresh: true,
  });
  const assessments = evaluateLatestRisks(weather, {
    crop: doc.crop.name,
    stage: doc.crop.stage ?? null,
  });
  const computedAt = new Date();
  await RiskSnapshot.insertMany(
    assessments.map((assessment) => ({
      farm: doc._id,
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
    })),
  );
  return assessments.map((assessment) => ({
    riskType: assessment.riskType,
    level: assessment.level,
    explanation: assessment.explanation,
  }));
}

export function defaultRiskAlertDeps(): RiskAlertJobDeps {
  return {
    listFarms: async (limit) => {
      const farms = await Farm.find({}).select('_id owner name').limit(limit).lean();
      return farms.map((farm) => ({
        id: String(farm._id),
        ownerId: String(farm.owner),
        name: farm.name,
      }));
    },
    refreshFarmRisk: refreshFarmRiskFromWeather,
    recentlyAlerted: async (farmId, riskType, since) => {
      const existing = await AuditLog.findOne({
        action: 'scheduler_risk_alert',
        entityId: farmId,
        'meta.riskType': riskType,
        at: { $gte: since },
      }).lean();
      return Boolean(existing);
    },
    sendPush: sendPushToUser,
    persistNotification: async ({ userId, title, body, link }) => {
      await createNotification({
        audience: 'user',
        userId,
        type: 'risk_alert',
        title,
        body,
        link,
      });
    },
    audit: auditToDb,
  };
}

// --- Runner ------------------------------------------------------------------

export interface SchedulerHandle {
  config: SchedulerConfig;
  stop: () => void;
  /** Run one tick now (used by tests with fake timers / injected clock). */
  tick: (now?: Date) => Promise<string[]>;
  /**
   * Boot catch-up check started by startScheduler: resolves with the jobs
   * it fired (['riskAlert'] when a missed 06:00 Dhaka run was caught up,
   * [] otherwise). Never rejects.
   */
  ready: Promise<string[]>;
}

export interface SchedulerDeps {
  riskDeps?: RiskAlertJobDeps;
  marketDeps?: MarketCheckJobDeps;
  /**
   * True when a 'scheduler_risk_run' audit entry already exists for the
   * given zoned (Asia/Dhaka) day — the catch-up dedupe check. Defaults to
   * an AuditLog query when production deps are in use; when custom
   * riskDeps are injected without this checker, catch-up stays off so
   * unit tests never touch the database implicitly.
   */
  hasRiskRunOn?: (day: { start: Date; end: Date; date: string }) => Promise<boolean>;
  /** Injectable clock for tests; defaults to the real clock. */
  now?: () => Date;
  /** Injectable timer for tests; defaults to global setInterval. */
  setIntervalFn?: (fn: () => void, ms: number) => unknown;
  clearIntervalFn?: (handle: unknown) => void;
}

async function hasRiskRunOnFromDb(day: { start: Date; end: Date }): Promise<boolean> {
  const existing = await AuditLog.exists({
    action: 'scheduler_risk_run',
    at: { $gte: day.start, $lt: day.end },
  });
  return Boolean(existing);
}

/**
 * Start the scheduler. Returns null (and starts nothing) when disabled —
 * the safe default. Ticks every 30s and fires each job at most once per
 * matching minute; a job still running is never overlapped.
 *
 * Catch-up-on-boot: if today's 06:00 Asia/Dhaka risk run time has passed
 * and no 'scheduler_risk_run' audit entry exists for today (Dhaka date),
 * the risk job runs once immediately — and likewise on any later tick
 * that finds the scheduled minute was missed (host slept / event loop
 * stalled). Dedupe is the audit entry itself, checked at most once per
 * Dhaka date per process; the job's existing per-farm 24h alert cooldown
 * additionally prevents duplicate push alerts if a run ever repeats.
 */
export function startScheduler(
  config: SchedulerConfig = loadSchedulerConfig(),
  deps: SchedulerDeps = {},
): SchedulerHandle | null {
  if (!config.enabled) {
    logger.info('Scheduler disabled (set SCHEDULER_ENABLED=true to enable automated flows)');
    return null;
  }
  let riskSchedule: CronSchedule;
  let marketSchedule: CronSchedule;
  try {
    riskSchedule = parseCron(config.riskCron);
    marketSchedule = parseCron(config.marketCron);
    // Validate the timezone now: an invalid IANA name otherwise throws
    // inside every tick (unhandled rejection) instead of at startup.
    new Intl.DateTimeFormat('en-US', { timeZone: config.timezone });
  } catch (error) {
    // A malformed optional scheduler value degrades the scheduler only —
    // it must never take the whole API down at boot.
    logger.warn({ err: error }, 'Scheduler config invalid; scheduler disabled');
    return null;
  }
  const riskDeps = deps.riskDeps ?? defaultRiskAlertDeps();
  const marketDeps = deps.marketDeps ?? { audit: auditToDb };
  const hasRiskRunOn = deps.hasRiskRunOn ?? (deps.riskDeps ? undefined : hasRiskRunOnFromDb);
  const clock = deps.now ?? (() => new Date());
  const lastFiredMinute = new Map<string, string>();
  const running = new Set<string>();
  // Zoned date for which the catch-up audit check has been settled in this
  // process (run found, or catch-up fired) — avoids an AuditLog query on
  // every 30s tick for the rest of the day.
  let catchUpSettledDate: string | undefined;
  let lastCatchUpAttemptMs = 0;
  const riskOnceDaily = riskSchedule.hour.size === 1 && riskSchedule.minute.size === 1;

  const runJob = async (
    name: string,
    run: () => Promise<unknown>,
    fired: string[],
  ): Promise<boolean> => {
    if (running.has(name)) return false;
    running.add(name);
    fired.push(name);
    try {
      await run();
      return true;
    } catch (error) {
      logger.warn({ err: error, job: name }, 'Scheduled job failed');
      return false;
    } finally {
      running.delete(name);
    }
  };

  const tickInternal = async (now: Date, catchUpOnly: boolean): Promise<string[]> => {
    const fired: string[] = [];
    const today = zonedDateString(now, config.timezone);

    if (!catchUpOnly) {
      const minuteKey = now.toISOString().slice(0, 16);
      const jobs: Array<{ name: string; schedule: CronSchedule; run: () => Promise<unknown> }> = [
        { name: 'riskAlert', schedule: riskSchedule, run: () => runRiskAlertJob(config, riskDeps) },
        { name: 'marketCheck', schedule: marketSchedule, run: () => runMarketCheckJob(marketDeps) },
      ];
      for (const job of jobs) {
        if (!cronMatches(job.schedule, now, config.timezone)) continue;
        if (lastFiredMinute.get(job.name) === minuteKey || running.has(job.name)) continue;
        // A once-daily risk run already confirmed for today (e.g. caught
        // up on boot, or run by another instance) must not fire again in
        // the scheduled minute after a restart.
        if (job.name === 'riskAlert' && riskOnceDaily && catchUpSettledDate === today) continue;
        lastFiredMinute.set(job.name, minuteKey);
        const ok = await runJob(job.name, job.run, fired);
        if (job.name === 'riskAlert' && ok) catchUpSettledDate = today;
      }
      if (fired.length > 0) return fired;
    }

    // Catch-up: scheduled time passed, no run recorded today → run once.
    if (!hasRiskRunOn) return fired;
    if (catchUpSettledDate === today || running.has('riskAlert')) return fired;
    if (!catchUpDue(riskSchedule, now, config.timezone)) return fired;
    // Throttle retries when the audit check itself fails (e.g. DB down):
    // at most one attempt per 10 minutes, never a crash, never a guess —
    // without proof that no run happened, we do not fire.
    if (now.getTime() - lastCatchUpAttemptMs < 10 * 60 * 1000) return fired;
    lastCatchUpAttemptMs = now.getTime();
    let alreadyRan: boolean;
    try {
      alreadyRan = await hasRiskRunOn(zonedDayRangeUtc(now, config.timezone));
    } catch (error) {
      logger.warn({ err: error }, 'Scheduler catch-up audit check failed; will retry');
      return fired;
    }
    if (alreadyRan) {
      catchUpSettledDate = today;
      return fired;
    }
    logger.info(
      { date: today, riskCron: config.riskCron, timezone: config.timezone },
      'Scheduler catch-up: missed risk run for today, running now',
    );
    const ok = await runJob(
      'riskAlert',
      () => runRiskAlertJob(config, riskDeps, 'catchup'),
      fired,
    );
    // Only settle on success: a failed catch-up (no audit marker written)
    // is retried on a later tick, throttled by lastCatchUpAttemptMs.
    if (ok) catchUpSettledDate = today;
    return fired;
  };

  const tick = (now: Date = clock()): Promise<string[]> => tickInternal(now, false);

  const setIntervalFn = deps.setIntervalFn ?? ((fn, ms) => setInterval(fn, ms));
  const clearIntervalFn =
    deps.clearIntervalFn ?? ((handle) => clearInterval(handle as ReturnType<typeof setInterval>));
  const timer = setIntervalFn(() => {
    void tick().catch((error) => logger.warn({ err: error }, 'Scheduler tick failed'));
  }, 30_000);
  // Never keep the process alive just for the scheduler.
  (timer as { unref?: () => void })?.unref?.();

  logger.info(
    { riskCron: config.riskCron, marketCron: config.marketCron, timezone: config.timezone },
    'Scheduler enabled',
  );
  // Boot catch-up: check immediately instead of waiting for the first
  // interval tick, so a host waking after 06:00 Dhaka runs today's risk
  // job right away. Catch-up-only, so boot never fires other jobs early.
  const ready = tickInternal(clock(), true).catch((error) => {
    logger.warn({ err: error }, 'Scheduler boot catch-up failed');
    return [] as string[];
  });
  return { config, tick, ready, stop: () => clearIntervalFn(timer) };
}
