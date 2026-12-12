import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { AdminStatsChartCard, DistrictRiskChartCard } from '@/components/domain/viz/VizCards';
import { districtRiskData, riskLevelData, usersByRoleData } from '@/components/domain/viz/vizData';
import { changeAppLanguage } from '@/i18n';
import type { AdminStats, AreaRiskOverview } from '@/api/types';

const stats: AdminStats = {
  generatedAt: '2026-01-02T10:00:00.000Z',
  users: { total: 13, farmers: 10, officers: 2, admins: 1, pendingOfficers: 1, newLast7Days: 3 },
  farms: { total: 4, districtsCovered: 3, withRiskData: 4, withoutRiskData: 0 },
  risks: { latestByLevel: { high: 2, moderate: 1, low: 1, unknown: 0 }, farmsWithActiveAlerts: 2 },
  advice: { total: 7, last7Days: 5, escalated: 2 },
  feedback: { total: 6, followed: { yes: 3, partly: 2, no: 1 }, positiveRatePercent: 83 },
  knowledge: { sources: 10, verifiedSources: 8, chunks: 30, verifiedChunks: 25, chunkVerificationPercent: 83 },
  backtests: { total: 3 },
  support: { open: 2, inProgress: 1, total: 3 },
  weatherCache: { entries: 5, staleEntries: 1, newestFetchedAt: '2026-01-02T09:00:00.000Z' },
};

const areaRisk: AreaRiskOverview = {
  district: 'Dhaka',
  upazila: null,
  totalFarms: 4,
  farmsWithoutRiskData: 0,
  evaluatedAt: '2026-01-02T10:00:00.000Z',
  farmsAtRisk: { high: 2, moderate: 1, low: 1, unknown: 0 },
  dominantRisks: [{ riskType: 'heat', count: 2 }],
};

describe('viz data shaping (real API payloads only)', () => {
  it('maps admin stats users-by-role and risk levels verbatim', () => {
    expect(
      usersByRoleData(stats, { farmer: 'Farmer', officer: 'Officer', admin: 'Admin' }).map((d) => [d.label, d.value]),
    ).toEqual([
      ['Farmer', 10],
      ['Officer', 2],
      ['Admin', 1],
    ]);
    expect(
      riskLevelData(stats.risks.latestByLevel, { high: 'H', moderate: 'M', low: 'L', unknown: 'U' }).map(
        (d) => d.value,
      ),
    ).toEqual([2, 1, 1, 0]);
  });

  it('maps district area-risk farmsAtRisk verbatim', () => {
    expect(
      districtRiskData(areaRisk, { high: 'H', moderate: 'M', low: 'L', unknown: 'U' }).map((d) => [d.key, d.value]),
    ).toEqual([
      ['high', 2],
      ['moderate', 1],
      ['low', 1],
      ['unknown', 0],
    ]);
  });
});

describe('viz cards', () => {
  beforeEach(async () => {
    await act(async () => {
      await changeAppLanguage('en');
    });
  });

  it('admin ECharts card is collapsed first, then shows real values + source on expand', async () => {
    render(<AdminStatsChartCard stats={stats} />);
    const trigger = screen.getByRole('button', { name: /Platform charts \(ECharts\)/ });
    expect(screen.queryByText(/Farmer: 10/)).not.toBeInTheDocument();

    fireEvent.click(trigger);

    expect(await screen.findByText(/Farmer: 10/)).toBeInTheDocument();
    expect(screen.getByText(/Source: live platform statistics/)).toBeInTheDocument();
    // Lazy ECharts chunk resolves and mounts its chart regions.
    expect(await screen.findByRole('img', { name: 'Users by role' }, { timeout: 15000 })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Farms by latest risk level' })).toBeInTheDocument();
  }, 30_000);

  it('officer D3 card is collapsed first, then draws bars with real values on expand', async () => {
    const { container } = render(<DistrictRiskChartCard areaRisk={areaRisk} />);
    const trigger = screen.getByRole('button', { name: /District risk chart \(D3\)/ });
    expect(container.querySelectorAll('svg rect')).toHaveLength(0);

    fireEvent.click(trigger);

    expect(await screen.findByText(/Source: latest risk snapshots/)).toBeInTheDocument();
    const svg = await screen.findByRole('img', { name: 'Farms by risk level' }, { timeout: 15000 });
    expect(svg.querySelectorAll('rect')).toHaveLength(4);
    expect(svg.textContent).toContain('Risk');
  }, 30_000);
});
