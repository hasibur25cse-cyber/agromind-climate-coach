import { describe, expect, it } from 'vitest';
import { CAPABILITIES } from '../src/services/capabilities.js';
import { runRiskAlertJob, type RiskAlertJobDeps, type SchedulerConfig } from '../src/services/scheduler.js';

describe('capabilities honesty', () => {
  it('env-gated capabilities say so in their honest note', () => {
    const byId = Object.fromEntries(CAPABILITIES.map((c: { id: string; honestNote: string }) => [c.id, c.honestNote]));
    expect(byId['hybrid-rag']).toMatch(/env-gated/i);
    expect(byId['storage']).toMatch(/env-gated/i);
    expect(byId['realtime']).toMatch(/SCHEDULER_ENABLED/);
    expect(byId['prefect-workflow']).toMatch(/not run by the API server/i);
  });
});

describe('scheduler truncation visibility', () => {
  it('marks truncated when farms exceed the cap and checks only the cap', async () => {
    const config = {
      enabled: true, riskCron: '0 6 * * *', marketCron: '0 9 * * 1', timezone: 'Asia/Dhaka',
      riskCooldownHours: 24, maxFarmsPerRun: 2,
    } as SchedulerConfig;
    const audits: Array<{ action: string; meta: Record<string, unknown> }> = [];
    const deps: RiskAlertJobDeps = {
      listFarms: async (limit: number) =>
        Array.from({ length: Math.min(limit, 5) }, (_, i) => ({ id: `f${i}`, ownerId: 'o1', name: `Farm ${i}` })),
      refreshFarmRisk: async () => [{ riskType: 'heat', level: 'low', explanation: 'ok' }],
      recentlyAlerted: async () => false,
      sendPush: async () => ({ configured: false, subscriptions: 0, sent: 0, pruned: 0 }),
      audit: async (action: string, _entityId: string | undefined, meta: Record<string, unknown>) => { audits.push({ action, meta }); },
      now: () => new Date('2026-12-23T00:00:00Z'),
    };
    const result = await runRiskAlertJob(config, deps);
    expect(result.truncated).toBe(true);
    expect(result.farmsChecked).toBe(2);
    expect(audits.find((a) => a.action === 'scheduler_risk_run')?.meta.truncated).toBe(true);
  });
});
