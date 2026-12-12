import { Suspense, lazy } from 'react';
import { useTranslation } from 'react-i18next';
import { BarChart3 } from 'lucide-react';
import { CollapsibleSection } from '@/components/common/CollapsibleSection';
import type { AdminStats, AreaRiskOverview } from '@/api/types';
import { formatDateTime, formatNumber } from '@/lib/utils';
import { districtRiskData, riskLevelData, usersByRoleData, type VizDatum } from './vizData';

// Heavy libraries (Apache ECharts, D3.js) load only when a card is expanded:
// the collapsed headers below are part of the normal page bundle, the chart
// chunks are fetched on first open.
const AdminStatsEChart = lazy(() => import('./AdminStatsEChart'));
const DistrictRiskD3Chart = lazy(() => import('./DistrictRiskD3Chart'));

function DataList({ data, language }: { data: VizDatum[]; language: string }) {
  return (
    <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {data.map((d) => (
        <li key={d.key} className="inline-flex items-center gap-1.5">
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: d.color }}
            aria-hidden="true"
          />
          {d.label}: {formatNumber(d.value, language)}
        </li>
      ))}
    </ul>
  );
}

function ChartFallback() {
  const { t } = useTranslation();
  return (
    <div className="flex h-40 items-center justify-center text-sm text-muted-foreground" role="status">
      {t('viz.chartLoading')}
    </div>
  );
}

/**
 * Additive, collapsed ECharts card for the admin dashboard. Uses only the
 * GET /api/admin/stats payload the page already fetched.
 */
export function AdminStatsChartCard({ stats }: { stats: AdminStats }) {
  const { t, i18n } = useTranslation();
  const users = usersByRoleData(stats, {
    farmer: t('roles.farmer'),
    officer: t('roles.officer'),
    admin: t('roles.admin'),
  });
  const risks = riskLevelData(stats.risks.latestByLevel, {
    high: t('riskLevel.high'),
    moderate: t('riskLevel.moderate'),
    low: t('riskLevel.low'),
    unknown: t('riskLevel.unknown'),
  });

  return (
    <CollapsibleSection
      className="mt-6"
      icon={<BarChart3 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />}
      title={t('viz.adminChartTitle')}
      description={t('viz.adminChartSubtitle')}
    >
      <Suspense fallback={<ChartFallback />}>
        <AdminStatsEChart stats={stats} />
      </Suspense>
      <DataList data={[...users, ...risks]} language={i18n.language} />
      <p className="mt-2 text-2xs text-muted-foreground">
        {t('viz.sourceAdminStats')} · {t('admin.dashboard.generatedAt')}:{' '}
        {formatDateTime(stats.generatedAt, i18n.language)}
      </p>
    </CollapsibleSection>
  );
}

/**
 * Additive, collapsed D3 district-risk card for the officer dashboard. Uses
 * only the GET /api/officer/area-risk payload the page already fetched.
 */
export function DistrictRiskChartCard({ areaRisk }: { areaRisk: AreaRiskOverview }) {
  const { t, i18n } = useTranslation();
  const data = districtRiskData(areaRisk, {
    high: t('riskLevel.high'),
    moderate: t('riskLevel.moderate'),
    low: t('riskLevel.low'),
    unknown: t('riskLevel.unknown'),
  });

  return (
    <CollapsibleSection
      className="mt-5"
      icon={<BarChart3 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />}
      title={t('viz.districtRiskTitle')}
      description={t('viz.districtRiskSubtitle', {
        district: areaRisk.district ?? t('officer.allDistricts'),
      })}
    >
      <Suspense fallback={<ChartFallback />}>
        <DistrictRiskD3Chart areaRisk={areaRisk} />
      </Suspense>
      <DataList data={data} language={i18n.language} />
      <p className="mt-2 text-2xs text-muted-foreground">
        {t('viz.sourceAreaRisk')} · {t('officer.evaluatedAt')}:{' '}
        {formatDateTime(areaRisk.evaluatedAt, i18n.language)} · {t('officer.totalFarms')}:{' '}
        {formatNumber(areaRisk.totalFarms, i18n.language)}
      </p>
    </CollapsibleSection>
  );
}
