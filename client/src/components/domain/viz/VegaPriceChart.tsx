import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import embed from 'vega-embed';
import type { MarketPriceForecast } from '@/api/types';

/**
 * Round-3 track E — Vega-Lite price chart (lazy chunk: vega/vega-lite
 * load only when this card renders). Plots ONLY real published board
 * points plus, when history is sufficient, the labelled estimate line
 * with its confidence band. With the current 1-point seed it honestly
 * shows the single real point and no forecast.
 */
export default function VegaPriceChart({ data }: { data: MarketPriceForecast }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const el = ref.current;
    if (!el) return;
    const primaryVar = getComputedStyle(document.documentElement)
      .getPropertyValue('--primary')
      .trim();
    const primary = primaryVar ? `hsl(${primaryVar})` : '#2e7d32';

    const history = data.history.map((point) => ({
      date: point.date,
      value: point.mid,
      series: t('r3e.forecastHistory'),
    }));
    const forecastPoints =
      data.forecast.status === 'ok'
        ? data.forecast.points.map((point) => ({
            date: point.date,
            value: point.estimate,
            lower: point.lower,
            upper: point.upper,
            series: t('r3e.forecastEstimate'),
          }))
        : [];

    const spec = {
      $schema: 'https://vega.github.io/schema/vega-lite/v5.json',
      width: 'container',
      height: 200,
      background: 'transparent',
      layer: [
        ...(forecastPoints.length > 0
          ? [
              {
                data: { values: forecastPoints },
                mark: { type: 'area', opacity: 0.18, color: primary },
                encoding: {
                  x: { field: 'date', type: 'temporal' },
                  y: { field: 'lower', type: 'quantitative', title: null },
                  y2: { field: 'upper' },
                },
              },
              {
                data: { values: forecastPoints },
                mark: { type: 'line', strokeDash: [5, 4], color: primary, point: true },
                encoding: {
                  x: { field: 'date', type: 'temporal' },
                  y: { field: 'value', type: 'quantitative', title: null },
                  tooltip: [
                    { field: 'date', type: 'temporal' },
                    { field: 'value', type: 'quantitative', title: t('r3e.forecastEstimate') },
                    { field: 'lower', type: 'quantitative', title: t('r3e.forecastRange') },
                    { field: 'upper', type: 'quantitative' },
                  ],
                },
              },
            ]
          : []),
        {
          data: { values: history },
          mark: { type: 'line', color: primary, point: { filled: true, size: 70 } },
          encoding: {
            x: { field: 'date', type: 'temporal', title: null },
            y: { field: 'value', type: 'quantitative', title: null, scale: { zero: false } },
            tooltip: [
              { field: 'date', type: 'temporal' },
              { field: 'value', type: 'quantitative', title: t('r3e.forecastHistory') },
            ],
          },
        },
      ],
      config: {
        axis: { labelFontSize: 11, gridColor: 'rgba(128,128,128,0.25)' },
        view: { stroke: null },
      },
    };

    embed(el, spec as never, { actions: false, renderer: 'svg' }).catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => {
      cancelled = true;
      el.innerHTML = '';
    };
  }, [data, t]);

  if (failed) {
    return <p className="text-sm text-muted-foreground">{t('r3e.chartFailed')}</p>;
  }
  return <div ref={ref} className="w-full" role="img" aria-label={t('r3e.forecastTitle')} />;
}
