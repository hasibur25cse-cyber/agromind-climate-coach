import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SCHEDULER_CONFIG,
  catchUpDue,
  cronMatches,
  loadSchedulerConfig,
  parseCron,
  runMarketCheckJob,
  runRiskAlertJob,
  schedulerConfigFromYamlMap,
  schedulerConfigToYaml,
  startScheduler,
  zonedDateString,
  zonedDayRangeUtc,
  type RiskAlertJobDeps,
  type SchedulerConfig,
} from '../src/services/scheduler.js';
import { parseYamlSubset } from '../src/services/formats.js';

const config: SchedulerConfig = { ...DEFAULT_SCHEDULER_CONFIG, enabled: true };

describe('cron parsing and matching (Asia/Dhaka)', () => {
  it('matches daily 06:00 Dhaka (= 00:00 UTC)', () => {
    const schedule = parseCron('0 6 * * *');
    expect(cronMatches(schedule, new Date('2026-12-13T00:00:00Z'))).toBe(true);
    expect(cronMatches(schedule, new Date('2026-12-13T00:01:00Z'))).toBe(false);
    expect(cronMatches(schedule, new Date('2026-12-13T06:00:00Z'))).toBe(false);
  });

  it('supports steps, ranges and lists', () => {
    const schedule = parseCron('*/15 9-11 * * 1');
    // 2026-12-14 is a Monday; 03:30 UTC = 09:30 Dhaka.
    expect(cronMatches(schedule, new Date('2026-12-14T03:30:00Z'))).toBe(true);
    expect(cronMatches(schedule, new Date('2026-12-14T03:31:00Z'))).toBe(false);
    // Tuesday same time: no match.
    expect(cronMatches(schedule, new Date('2026-12-15T03:30:00Z'))).toBe(false);
  });

  it('applies the dom/dow either-matches rule when both are restricted', () => {
    const schedule = parseCron('0 6 1 * 1');
    // 2026-12-14 Monday 06:00 Dhaka (not the 1st) still matches via dow.
    expect(cronMatches(schedule, new Date('2026-12-14T00:00:00Z'))).toBe(true);
    // 2026-12-15 Tuesday, not the 1st: no match.
    expect(cronMatches(schedule, new Date('2026-12-15T00:00:00Z'))).toBe(false);
  });

  it('rejects invalid expressions', () => {
    expect(() => parseCron('0 6 * *')).toThrow();
    expect(() => parseCron('61 6 * * *')).toThrow();
    expect(() => parseCron('0 6 * * mon')).toThrow();
    expect(() => parseCron('*/0 6 * * *')).toThrow();
  });
});

describe('scheduler config (env + YAML)', () => {
  it('is disabled by default with zero env', () => {
    expect(loadSchedulerConfig({}).enabled).toBe(false);
    expect(startScheduler(loadSchedulerConfig({}))).toBeNull();
  });

  it('env enables and overrides cron expressions', () => {
    const loaded = loadSchedulerConfig({
      SCHEDULER_ENABLED: 'true',
      SCHEDULER_RISK_CRON: '15 5 * * *',
      SCHEDULER_RISK_COOLDOWN_HOURS: '12',
    });
    expect(loaded.enabled).toBe(true);
    expect(loaded.riskCron).toBe('15 5 * * *');
    expect(loaded.riskCooldownHours).toBe(12);
  });

  it('YAML export round-trips through the parser', () => {
    const yaml = schedulerConfigToYaml(config);
    const restored = schedulerConfigFromYamlMap(parseYamlSubset(yaml));
    expect(restored).toEqual(config);
  });

  it('YAML import validates cron expressions', () => {
    expect(() =>
      schedulerConfigFromYamlMap(
        parseYamlSubset('scheduler:\n  jobs:\n    riskAlert:\n      cron: "99 6 * * *"\n'),
      ),
    ).toThrow();
  });
});

function riskDeps(overrides: Partial<RiskAlertJobDeps> = {}): RiskAlertJobDeps & {
  audits: Array<{ action: string; entityId?: string; meta: Record<string, unknown> }>;
  pushes: Array<{ userId: string; title: string }>;
} {
  const audits: Array<{ action: string; entityId?: string; meta: Record<string, unknown> }> = [];
  const pushes: Array<{ userId: string; title: string }> = [];
  return {
    audits,
    pushes,
    listFarms: async () => [
      { id: 'farm-1', ownerId: 'owner-1', name: 'Farm One' },
      { id: 'farm-2', ownerId: 'owner-2', name: 'Farm Two' },
    ],
    refreshFarmRisk: async (farm) =>
      farm.id === 'farm-1'
        ? [
            { riskType: 'heavy_rain', level: 'high', explanation: 'ভারী বৃষ্টির সম্ভাবনা।' },
            { riskType: 'heat', level: 'moderate', explanation: 'তাপ মাঝারি।' },
          ]
        : [{ riskType: 'drought', level: 'low', explanation: 'ঝুঁকি কম।' }],
    recentlyAlerted: async () => false,
    sendPush: async (userId, payload) => {
      pushes.push({ userId, title: payload.title });
      return { configured: true, subscriptions: 1, sent: 1, pruned: 0 };
    },
    audit: async (action, entityId, meta) => {
      audits.push({ action, entityId, meta });
    },
    now: () => new Date('2026-12-13T00:00:00Z'),
    ...overrides,
  };
}

describe('risk-alert job', () => {
  it('pushes only on high risk, audits alert + run', async () => {
    const deps = riskDeps();
    const result = await runRiskAlertJob(config, deps);
    expect(result).toEqual({
      farmsChecked: 2,
      farmsFailed: 0,
      highRisks: 1,
      alertsSent: 1,
      alertsSuppressedByCooldown: 0,
      truncated: false,
    });
    expect(deps.pushes).toHaveLength(1);
    expect(deps.pushes[0].userId).toBe('owner-1');
    expect(deps.audits.map((a) => a.action)).toEqual(['scheduler_risk_alert', 'scheduler_risk_run']);
    expect(deps.audits[0].meta.riskType).toBe('heavy_rain');
  });

  it('suppresses repeat alerts inside the cooldown (dedupe)', async () => {
    const deps = riskDeps({ recentlyAlerted: async () => true });
    const result = await runRiskAlertJob(config, deps);
    expect(result.alertsSent).toBe(0);
    expect(result.alertsSuppressedByCooldown).toBe(1);
    expect(deps.pushes).toHaveLength(0);
  });

  it('a failing farm does not block other farms', async () => {
    const deps = riskDeps({
      refreshFarmRisk: async (farm) => {
        if (farm.id === 'farm-1') throw new Error('weather unavailable');
        return [{ riskType: 'heat', level: 'high', explanation: 'তাপপ্রবাহ।' }];
      },
    });
    const result = await runRiskAlertJob(config, deps);
    expect(result.farmsFailed).toBe(1);
    expect(result.farmsChecked).toBe(1);
    expect(result.alertsSent).toBe(1);
  });
});

describe('market-check job (skeleton, never edits prices)', () => {
  it('records board-check-due with snapshot provenance and diff:null', async () => {
    const audits: Array<{ action: string; meta: Record<string, unknown> }> = [];
    const result = await runMarketCheckJob({
      audit: async (action, _entityId, meta) => {
        audits.push({ action, meta });
      },
      now: () => new Date('2026-12-14T03:30:00Z'),
    });
    expect(result.status).toBe('board_check_due');
    expect(result.diff).toBeNull();
    expect(result.requiresHumanApproval).toBe(true);
    expect(result.snapshotRetrievedAt).toBe('2026-12-10');
    expect(result.pricedCrops).toBeGreaterThan(0);
    expect(result.latestPriceDates.length).toBeGreaterThan(0);
    expect(audits).toHaveLength(1);
    expect(audits[0].action).toBe('market_board_check_due');
    expect(String(audits[0].meta.note)).toContain('no prices were changed');
  });
});

describe('scheduler runner (fake timers)', () => {
  it('fires each job once per matching minute and stops cleanly', async () => {
    vi.useFakeTimers();
    try {
      const deps = riskDeps();
      const marketAudits: string[] = [];
      const handle = startScheduler(
        { ...config, riskCron: '0 6 * * *', marketCron: '0 6 * * *' },
        {
          riskDeps: deps,
          marketDeps: {
            audit: async (action) => {
              marketAudits.push(action);
            },
          },
        },
      );
      expect(handle).not.toBeNull();

      // 2026-12-13T00:00Z = 06:00 Dhaka: both jobs due.
      const fired = await handle!.tick(new Date('2026-12-13T00:00:10Z'));
      expect(fired.sort()).toEqual(['marketCheck', 'riskAlert']);
      // Same minute again: deduped.
      expect(await handle!.tick(new Date('2026-12-13T00:00:40Z'))).toEqual([]);
      // Non-matching minute: nothing.
      expect(await handle!.tick(new Date('2026-12-13T01:00:00Z'))).toEqual([]);
      expect(marketAudits).toEqual(['market_board_check_due']);

      handle!.stop();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('scheduler catch-up-on-boot (missed 06:00 Asia/Dhaka run)', () => {
  const noTimers = {
    setIntervalFn: () => 0,
    clearIntervalFn: () => undefined,
  };

  it('computes the Dhaka day range in UTC for the audit dedupe check', () => {
    // 2026-12-13T02:00Z = 08:00 Dhaka on 2026-12-13.
    const day = zonedDayRangeUtc(new Date('2026-12-13T02:00:00Z'));
    expect(day.date).toBe('2026-12-13');
    expect(day.start.toISOString()).toBe('2026-12-12T18:00:00.000Z');
    expect(day.end.toISOString()).toBe('2026-12-13T18:00:00.000Z');
    expect(zonedDateString(new Date('2026-12-12T19:30:00Z'))).toBe('2026-12-13');
    const schedule = parseCron('0 6 * * *');
    expect(catchUpDue(schedule, new Date('2026-12-12T23:59:00Z'))).toBe(false); // 05:59 Dhaka
    expect(catchUpDue(schedule, new Date('2026-12-13T00:00:00Z'))).toBe(true); // 06:00 Dhaka
    expect(catchUpDue(schedule, new Date('2026-12-13T02:00:00Z'))).toBe(true); // 08:00 Dhaka
  });

  it('boot at 06:30 Dhaka with no run today runs the risk job once; second boot same day does not', async () => {
    const deps = riskDeps({ now: () => new Date('2026-12-13T00:30:00Z') });
    const checkedDays: Array<{ start: Date; end: Date; date: string }> = [];
    const hasRiskRunOn = async (day: { start: Date; end: Date; date: string }) => {
      checkedDays.push(day);
      return deps.audits.some((a) => a.action === 'scheduler_risk_run');
    };
    const handle = startScheduler(config, {
      ...noTimers,
      riskDeps: deps,
      now: () => new Date('2026-12-13T00:30:00Z'), // 06:30 Dhaka, host slept through 06:00
      hasRiskRunOn,
    });
    expect(handle).not.toBeNull();
    await expect(handle!.ready).resolves.toEqual(['riskAlert']);
    expect(checkedDays).toHaveLength(1);
    expect(checkedDays[0].date).toBe('2026-12-13');
    expect(checkedDays[0].start.toISOString()).toBe('2026-12-12T18:00:00.000Z');
    const run = deps.audits.find((a) => a.action === 'scheduler_risk_run');
    expect(run?.meta.trigger).toBe('catchup');
    expect(run?.meta.runDate).toBe('2026-12-13');
    // Later ticks the same Dhaka day never re-run or re-check.
    expect(await handle!.tick(new Date('2026-12-13T03:00:00Z'))).toEqual([]);
    expect(checkedDays).toHaveLength(1);
    expect(deps.audits.filter((a) => a.action === 'scheduler_risk_run')).toHaveLength(1);
    handle!.stop();
    // Second boot the same Dhaka day: the audit marker dedupes, no re-run.
    const second = startScheduler(config, {
      ...noTimers,
      riskDeps: deps,
      now: () => new Date('2026-12-13T04:00:00Z'), // 10:00 Dhaka
      hasRiskRunOn,
    });
    await expect(second!.ready).resolves.toEqual([]);
    expect(deps.audits.filter((a) => a.action === 'scheduler_risk_run')).toHaveLength(1);
    second!.stop();
  });

  it('boot after 06:00 Dhaka with a run already recorded today does not double-run', async () => {
    const deps = riskDeps({ now: () => new Date('2026-12-13T00:00:10Z') });
    const handle = startScheduler(config, {
      ...noTimers,
      riskDeps: deps,
      now: () => new Date('2026-12-13T00:00:10Z'), // 06:00:10 Dhaka, restart inside the minute
      hasRiskRunOn: async () => true, // 'scheduler_risk_run' audit entry exists for today
    });
    await expect(handle!.ready).resolves.toEqual([]);
    // Even the normal scheduled-minute tick must not fire a second run.
    expect(await handle!.tick(new Date('2026-12-13T00:00:40Z'))).toEqual([]);
    expect(deps.audits).toHaveLength(0);
    expect(deps.pushes).toHaveLength(0);
    handle!.stop();
  });

  it('boot at 05:59 Dhaka does not catch up early; a later missed minute still catches up', async () => {
    const deps = riskDeps({ now: () => new Date('2026-12-13T02:00:00Z') });
    let checks = 0;
    const handle = startScheduler(config, {
      ...noTimers,
      riskDeps: deps,
      now: () => new Date('2026-12-12T23:59:00Z'), // 05:59 Dhaka
      hasRiskRunOn: async () => {
        checks += 1;
        return false;
      },
    });
    await expect(handle!.ready).resolves.toEqual([]);
    expect(checks).toBe(0);
    // Host then slept through 06:00; the 08:00 Dhaka tick catches up.
    expect(await handle!.tick(new Date('2026-12-13T02:00:00Z'))).toEqual(['riskAlert']);
    expect(checks).toBe(1);
    handle!.stop();
  });

  it('a failing audit check never fires blindly and retries throttled', async () => {
    const deps = riskDeps({ now: () => new Date('2026-12-13T02:11:00Z') });
    let checks = 0;
    const handle = startScheduler(config, {
      ...noTimers,
      riskDeps: deps,
      now: () => new Date('2026-12-13T02:00:00Z'), // 08:00 Dhaka
      hasRiskRunOn: async () => {
        checks += 1;
        if (checks === 1) throw new Error('db unavailable');
        return false;
      },
    });
    await expect(handle!.ready).resolves.toEqual([]);
    expect(deps.audits).toHaveLength(0);
    // Within the 10-minute throttle: no re-check, no run.
    expect(await handle!.tick(new Date('2026-12-13T02:05:00Z'))).toEqual([]);
    expect(checks).toBe(1);
    // After the throttle the check retries and the catch-up runs.
    expect(await handle!.tick(new Date('2026-12-13T02:11:00Z'))).toEqual(['riskAlert']);
    expect(checks).toBe(2);
    handle!.stop();
  });
});
