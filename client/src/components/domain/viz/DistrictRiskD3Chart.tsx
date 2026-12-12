import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
// D3.js — only ever loaded via React.lazy from DistrictRiskChartCard, so it
// stays out of the main/officer initial bundle.
import { axisBottom, max, scaleBand, scaleLinear, select } from 'd3';
import type { AreaRiskOverview } from '@/api/types';
import { formatNumber } from '@/lib/utils';
import { districtRiskData } from './vizData';

/**
 * D3 horizontal bar chart of farms by latest risk level for one district,
 * from the real GET /api/officer/area-risk payload already fetched by the
 * officer dashboard (farmsAtRisk). No invented series.
 */
export default function DistrictRiskD3Chart({ areaRisk }: { areaRisk: AreaRiskOverview }) {
  const { t, i18n } = useTranslation();
  const svgRef = useRef<SVGSVGElement>(null);

  const data = districtRiskData(areaRisk, {
    high: t('riskLevel.high'),
    moderate: t('riskLevel.moderate'),
    low: t('riskLevel.low'),
    unknown: t('riskLevel.unknown'),
  });
  const title = t('viz.farmsByLevel');
  const language = i18n.language;

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const width = 640;
    const height = 240;
    const margin = { top: 8, right: 56, bottom: 28, left: 110 };
    const innerWidth = width - margin.left - margin.right;
    const innerHeight = height - margin.top - margin.bottom;

    const svg = select(svgEl)
      .attr('viewBox', `0 0 ${width} ${height}`)
      .attr('role', 'img')
      .attr('aria-label', title);
    svg.selectAll('*').remove();

    const x = scaleLinear()
      .domain([0, Math.max(1, max(data, (d) => d.value) ?? 0)])
      .nice()
      .range([0, innerWidth]);
    const y = scaleBand<string>()
      .domain(data.map((d) => d.key))
      .range([0, innerHeight])
      .padding(0.25);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    g.append('g')
      .attr('transform', `translate(0,${innerHeight})`)
      .call(axisBottom(x).ticks(5).tickFormat((v) => formatNumber(Number(v), language)))
      .selectAll('text')
      .attr('font-size', 11);

    const rows = g
      .selectAll('g.viz-row')
      .data(data)
      .join('g')
      .attr('class', 'viz-row')
      .attr('transform', (d) => `translate(0,${y(d.key) ?? 0})`);

    rows
      .append('text')
      .attr('x', -8)
      .attr('y', y.bandwidth() / 2)
      .attr('dy', '0.35em')
      .attr('text-anchor', 'end')
      .attr('font-size', 12)
      .attr('fill', 'currentColor')
      .text((d) => d.label);

    rows
      .append('rect')
      .attr('height', y.bandwidth())
      .attr('rx', 6)
      .attr('fill', (d) => d.color)
      .attr('width', (d) => x(d.value));

    rows
      .append('text')
      .attr('x', (d) => x(d.value) + 6)
      .attr('y', y.bandwidth() / 2)
      .attr('dy', '0.35em')
      .attr('font-size', 12)
      .attr('font-weight', 600)
      .attr('fill', 'currentColor')
      .text((d) => formatNumber(d.value, language));
    // Rebuild when the underlying real data or the language labels change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(data), title, language]);

  return <svg ref={svgRef} className="h-auto w-full text-foreground" />;
}
