import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Plotly from 'plotly.js-dist-min';
import type { YieldList } from '@/api/types';

/**
 * Round-3 track E — Plotly yield-comparison chart (lazy chunk:
 * plotly.js-dist-min loads only when this card renders). Data is the
 * verified BBS average yield per acre (2024-25) from GET /api/yield —
 * no figure without a BBS table entry.
 */
export default function PlotlyYieldChart({ data }: { data: YieldList }) {
  const { t, i18n } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const primaryVar = getComputedStyle(document.documentElement)
      .getPropertyValue('--primary')
      .trim();
    const primary = primaryVar ? `hsl(${primaryVar})` : '#2e7d32';
    const bn = i18n.language.startsWith('bn');

    const rows = data.crops
      .flatMap((crop) =>
        crop.variants.map((variant) => ({
          label: bn ? variant.nameBn : variant.nameEn,
          kgPerAcre: variant.kgPerAcre,
        })),
      )
      .sort((a, b) => a.kgPerAcre - b.kgPerAcre);

    Plotly.newPlot(
      el,
      [
        {
          type: 'bar',
          orientation: 'h',
          x: rows.map((row) => row.kgPerAcre),
          y: rows.map((row) => row.label),
          marker: { color: primary },
          hovertemplate: `%{y}: %{x} ${t('r3e.yieldKgPerAcre')}<extra></extra>`,
        },
      ],
      {
        margin: { l: 110, r: 16, t: 8, b: 40 },
        height: Math.max(260, rows.length * 26),
        paper_bgcolor: 'transparent',
        plot_bgcolor: 'transparent',
        font: { size: 12 },
        xaxis: { title: { text: t('r3e.yieldKgPerAcre') }, gridcolor: 'rgba(128,128,128,0.25)' },
        yaxis: { automargin: true },
      },
      { responsive: true, displayModeBar: false },
    ).catch(() => setFailed(true));

    return () => {
      Plotly.purge(el);
    };
  }, [data, i18n.language, t]);

  if (failed) {
    return <p className="text-sm text-muted-foreground">{t('r3e.chartFailed')}</p>;
  }
  return <div ref={ref} className="w-full" role="img" aria-label={t('r3e.yieldChartTitle')} />;
}
