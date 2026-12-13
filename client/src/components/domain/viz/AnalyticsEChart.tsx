import { useEffect, useRef } from 'react';
// Apache ECharts, tree-shaken core build — same pattern as
// AdminStatsEChart; loaded only via React.lazy from AnalyticsCards so it
// stays out of the initial officer/admin bundle.
import * as echarts from 'echarts/core';
import { BarChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([BarChart, GridComponent, LegendComponent, TooltipComponent, CanvasRenderer]);

export interface AnalyticsSeries {
  name: string;
  color: string;
  values: Array<number | null>;
}

/** Grouped ECharts bars: one category per district, one series per metric. */
export default function AnalyticsEChart({
  categories,
  series,
  ariaLabel,
  maxValue,
}: {
  categories: string[];
  series: AnalyticsSeries[];
  ariaLabel: string;
  maxValue?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || categories.length === 0) return;
    if (!document.createElement('canvas').getContext('2d')) return;
    let chart: echarts.ECharts | null = null;
    let observer: ResizeObserver | null = null;
    try {
      chart = echarts.init(el);
      chart.setOption({
        tooltip: { trigger: 'axis' },
        legend: { top: 0, textStyle: { fontSize: 11 } },
        grid: { left: 8, right: 8, top: 36, bottom: 4, containLabel: true },
        xAxis: {
          type: 'category',
          data: categories,
          axisLabel: { interval: 0, fontSize: 11, rotate: categories.length > 6 ? 30 : 0 },
        },
        yAxis: { type: 'value', minInterval: 1, max: maxValue },
        series: series.map((item) => ({
          name: item.name,
          type: 'bar',
          barMaxWidth: 40,
          label: { show: true, position: 'top', fontSize: 11 },
          itemStyle: { color: item.color, borderRadius: [6, 6, 0, 0] },
          data: item.values,
        })),
      } satisfies echarts.EChartsCoreOption);
      if (typeof ResizeObserver !== 'undefined') {
        observer = new ResizeObserver(() => chart?.resize());
        observer.observe(el);
      }
    } catch {
      // Canvas unavailable (e.g. jsdom): the card's data list still shows
      // every real value.
    }
    return () => {
      observer?.disconnect();
      chart?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(categories), JSON.stringify(series), maxValue]);

  return <div ref={ref} className="h-64 w-full" role="img" aria-label={ariaLabel} />;
}
