import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
// Chart.js, tree-shaken registration. This module is only ever loaded via
// React.lazy from CapabilitiesChartCard, so Chart.js stays out of the
// initial bundle and only loads on the /docs live dashboard.
import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  LinearScale,
  Tooltip,
} from 'chart.js';
import type { Capability } from '@/api/types';
import { capabilitiesByCategory } from './capabilitiesChartData';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip);

// Restrained agriculture greens/earth tones, matching the site theme.
const PALETTE = [
  '#2e7d32',
  '#558b2f',
  '#7cb342',
  '#00897b',
  '#6d8f3f',
  '#a1887f',
  '#43a047',
  '#26a69a',
  '#9ccc65',
  '#8d6e63',
];

export default function CapabilitiesChartJs({ capabilities }: { capabilities: Capability[] }) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const data = capabilitiesByCategory(capabilities);

  useEffect(() => {
    if (!canvasRef.current) return;
    const chart = new Chart(canvasRef.current, {
      type: 'bar',
      data: {
        labels: data.map((d) => d.label),
        datasets: [
          {
            label: t('docs.live.chartSeries'),
            data: data.map((d) => d.value),
            backgroundColor: data.map((_, i) => PALETTE[i % PALETTE.length]),
            borderRadius: 6,
            maxBarThickness: 44,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { tooltip: { enabled: true } },
        scales: {
          x: { ticks: { autoSkip: false, maxRotation: 45, font: { size: 11 } } },
          y: { beginAtZero: true, ticks: { stepSize: 1, precision: 0 } },
        },
      },
    });
    return () => chart.destroy();
    // data is derived from capabilities; re-create when the registry changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capabilities, t]);

  return (
    <div>
      <div className="h-64">
        <canvas ref={canvasRef} role="img" aria-label={t('docs.live.chartTitle')} />
      </div>
      <ul className="sr-only">
        {data.map((d) => (
          <li key={d.label}>
            {d.label}: {d.value}
          </li>
        ))}
      </ul>
    </div>
  );
}
