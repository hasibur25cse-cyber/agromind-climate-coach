import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SCHEDULER_CONFIG,
  cronMatches,
  loadSchedulerConfig,
  parseCron,
  runMarketCheckJob,
  runRiskAlertJob,
  schedulerConfigFromYamlMap,
  schedulerConfigToYaml,
  startScheduler,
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
