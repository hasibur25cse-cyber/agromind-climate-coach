import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
// Apache ECharts, tree-shaken core build + direct init (lighter than
// echarts-for-react). This module is only ever loaded via React.lazy from
// AdminStatsChartCard, so ECharts stays out of the main/admin initial bundle.
import * as echarts from 'echarts/core';
import { BarChart } from 'echarts/charts';
import { GridComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { AdminStats } from '@/api/types';
import { riskLevelData, usersByRoleData, type VizDatum } from './vizData';

echarts.use([BarChart, GridComponent, TooltipComponent, CanvasRenderer]);

function barOption(data: VizDatum[], seriesName: string): echarts.EChartsCoreOption {
  return {
    tooltip: { trigger: 'item' },
    grid: { left: 8, right: 8, top: 28, bottom: 4, containLabel: true },
    xAxis: {
      type: 'category',
      data: data.map((d) => d.label),
      axisLabel: { interval: 0, fontSize: 11 },
    },
    yAxis: { type: 'value', minInterval: 1 },
    series: [
      {
        name: seriesName,
        type: 'bar',
        barMaxWidth: 56,
        label: { show: true, position: 'top' },
        data: data.map((d) => ({
          value: d.value,
          name: d.label,
          itemStyle: { color: d.color, borderRadius: [6, 6, 0, 0] },
        })),
      },
    ],
  };
}

/**
 * ECharts bars from the real GET /api/admin/stats payload already fetched by
 * the admin dashboard: users by role + farms by latest risk level.
 */
export default function AdminStatsEChart({ stats }: { stats: AdminStats }) {
  const { t } = useTranslation();
  const usersRef = useRef<HTMLDivElement>(null);
  const risksRef = useRef<HTMLDivElement>(null);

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
  const usersTitle = t('viz.usersByRole');
  const risksTitle = t('viz.farmsByRiskLevel');

  useEffect(() => {
    const charts: echarts.ECharts[] = [];
    const observers: ResizeObserver[] = [];
    const mount = (el: HTMLDivElement | null, option: echarts.EChartsCoreOption) => {
      if (!el) return;
      // No 2D canvas (very old browser / jsdom): skip init, the card's data
      // list still shows every real value.
      if (!document.createElement('canvas').getContext('2d')) return;
      try {
        const chart = echarts.init(el);
        chart.setOption(option);
        charts.push(chart);
        if (typeof ResizeObserver !== 'undefined') {
          const observer = new ResizeObserver(() => chart.resize());
          observer.observe(el);
          observers.push(observer);
        }
      } catch {
        // Canvas unavailable (e.g. jsdom): the accessible data list in the
        // card wrapper still shows every real value.
      }
    };
    mount(usersRef.current, barOption(users, usersTitle));
    mount(risksRef.current, barOption(risks, risksTitle));
    return () => {
      observers.forEach((o) => o.disconnect());
      charts.forEach((c) => c.dispose());
    };
    // Rebuild when the underlying real data or the language labels change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(users), JSON.stringify(risks), usersTitle, risksTitle]);

  return (
    <div className="grid gap-5 md:grid-cols-2">
      <figure>
        <figcaption className="mb-1 text-xs font-semibold">{usersTitle}</figcaption>
        <div ref={usersRef} className="h-64 w-full" role="img" aria-label={usersTitle} />
      </figure>
      <figure>
        <figcaption className="mb-1 text-xs font-semibold">{risksTitle}</figcaption>
        <div ref={risksRef} className="h-64 w-full" role="img" aria-label={risksTitle} />
      </figure>
    </div>
  );
}
