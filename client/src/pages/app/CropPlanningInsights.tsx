import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bug, CloudSun, Info, TrendingUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CollapsibleSection } from '@/components/common/CollapsibleSection';
import { InlineSkeleton } from '@/components/common/States';
import { PestImage, RiskPhoto } from '@/components/domain/ItemPhotos';
import { useCropMarket, useCropPestRisks } from '@/api/hooks';
import { YieldEstimator } from './YieldEstimator';
import type { BilingualNote } from '@/api/types';
import { formatDate, formatNumber } from '@/lib/utils';
import { marketUnitLabel } from '@/lib/labels';

/**
 * Round 2, Phase B2 (point 9): while the farmer plans a crop, show for that
 * selected crop only —
 *  (a) a compact market outlook panel (latest verified price, current
 *      demand, availability and regional/national demand notes, a clearly
 *      labelled 2–3 month estimate, and export information), and
 *  (b) a "View risks" button opening the crop's pest + weather risks.
 * The market panel hides silently when the market endpoint fails, and the
 * price/estimate blocks hide when the crop has no verified price — never
 * placeholder numbers.
 */
export function CropPlanningInsights({ cropKey }: { cropKey: string | null }) {
  const { t, i18n } = useTranslation();
  const bn = i18n.language !== 'en';
  const [risksOpen, setRisksOpen] = useState(false);

  useEffect(() => {
    setRisksOpen(false);
  }, [cropKey]);

  const marketQuery = useCropMarket(cropKey);
  const pestsQuery = useCropPestRisks(risksOpen ? cropKey : null);

  if (!cropKey) return null;

  const market = marketQuery.data ?? null;
  const pests = pestsQuery.data ?? null;

  const note = (value: BilingualNote | string | null | undefined): string => {
    if (!value) return '';
    return typeof value === 'string' ? value : bn ? value.bn : value.en;
  };

  const directionArrow = (direction: string): string => {
    const d = direction.toLowerCase();
    if (d.includes('up') || d.includes('rise') || d.includes('increas')) return '↗';
    if (d.includes('down') || d.includes('fall') || d.includes('decreas')) return '↘';
    if (d.includes('stable') || d.includes('flat') || d.includes('steady')) return '→';
    return '';
  };

  return (
    <div className="space-y-3">
      {market ? (
        <section
          aria-label={t('planning.market.title')}
          className="rounded-2xl border border-border/80 bg-card p-4 shadow-xs"
        >
          <div className="flex items-center gap-3">
            {market.imageSlug ? (
              <img
                src={`/images/crops/${market.imageSlug}.jpg`}
                alt=""
                className="h-11 w-11 shrink-0 rounded-lg object-cover"
                loading="lazy"
              />
            ) : (
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                <TrendingUp className="h-5 w-5 text-primary" aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0">
              <h3 className="text-sm font-semibold">{t('planning.market.title')}</h3>
              <p className="truncate text-xs text-muted-foreground">{bn ? market.nameBn : market.nameEn}</p>
            </div>
          </div>

          {market.latestPrice ? (
            <div className="mt-3">
              <p className="text-sm">
                <span className="font-medium">{t('planning.market.latestPrice')}: </span>
                <span className="font-semibold text-primary">
                  ৳{formatNumber(market.latestPrice.low, i18n.language)}–
                  {formatNumber(market.latestPrice.high, i18n.language)}
                </span>
                <span className="text-muted-foreground">
                  {' '}
                  / {marketUnitLabel(market.latestPrice.unit, i18n.language)}
                </span>
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {market.latestPrice.market} · {t(`planning.market.${market.latestPrice.marketLevel}`)} ·{' '}
                {t('planning.market.sourceLine')}:{' '}
                {market.latestPrice.sourceUrl ? (
                  <a
                    href={market.latestPrice.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="underline"
                  >
                    {market.latestPrice.source}
                  </a>
                ) : (
                  market.latestPrice.source
                )}{' '}
                · {formatDate(market.latestPrice.priceDate, i18n.language)}
              </p>
            </div>
          ) : null}

          {market.demandNow ? (
            <p className="mt-2 text-sm">
              <span className="font-medium">{t('planning.market.demandNow')}: </span>
              <span className="font-semibold">
                {t(`planning.market.demand${market.demandNow.level.charAt(0).toUpperCase()}${market.demandNow.level.slice(1)}`)}
              </span>
              {note(market.demandNow.note) ? (
                <span className="text-muted-foreground"> — {note(market.demandNow.note)}</span>
              ) : null}
            </p>
          ) : null}

          {note(market.availabilityNote) ? (
            <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
              <span className="font-medium text-foreground">{t('planning.market.availability')}: </span>
              {note(market.availabilityNote)}
            </p>
          ) : null}
          {note(market.regionalDemand) ? (
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              <span className="font-medium text-foreground">{t('planning.market.regionalDemand')}: </span>
              {note(market.regionalDemand)}
            </p>
          ) : null}
          {note(market.nationalDemand) ? (
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              <span className="font-medium text-foreground">{t('planning.market.nationalDemand')}: </span>
              {note(market.nationalDemand)}
            </p>
          ) : null}

          {market.estimate ? (
            <div className="mt-3 rounded-xl bg-muted/50 px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-primary/15 px-2 py-0.5 text-2xs font-semibold text-primary">
                  {t('planning.market.estimateBadge')}
                </span>
                <span className="text-2xs text-muted-foreground">
                  {t('planning.market.confidence')}: {t(`planning.market.confidenceLevel.${market.estimate.confidence}`, { defaultValue: market.estimate.confidence })}
                </span>
              </div>
              {market.estimate.horizons.map((horizon) => (
                <p key={horizon.monthsAhead} className="mt-1.5 text-sm">
                  {t('planning.market.estimateMonths', {
                    value: formatNumber(horizon.monthsAhead, i18n.language),
                  })}
                  : ৳{formatNumber(horizon.low, i18n.language)}–
                  {formatNumber(horizon.high, i18n.language)}
                  <span className="text-muted-foreground">
                    {' '}
                    / {marketUnitLabel(horizon.unit, i18n.language)}
                  </span>
                  {directionArrow(horizon.direction) ? (
                    <span className="text-primary"> {directionArrow(horizon.direction)}</span>
                  ) : null}
                </p>
              ))}
              {note(market.estimate.methodNote) ? (
                <p className="mt-1 text-xs text-muted-foreground">{note(market.estimate.methodNote)}</p>
              ) : null}
            </div>
          ) : null}

          {market.exportInfo ? (
            <div className="mt-2 text-xs leading-5 text-muted-foreground">
              <p>
                <span className="font-medium text-foreground">{t('planning.market.exportNote')}: </span>
                {note(market.exportInfo.generalNote)}
              </p>
              {market.exportInfo.group ? (
                <p className="mt-0.5">
                  {market.exportInfo.group}
                  {market.exportInfo.groupValueUSD != null
                    ? ` · $${formatNumber(market.exportInfo.groupValueUSD, i18n.language)}`
                    : ''}{' '}
                  · {market.exportInfo.fiscalYear}
                  {market.exportInfo.topDestinations.length > 0
                    ? ` · ${market.exportInfo.topDestinations.map((d) => d.country).join(', ')}`
                    : ''}
                </p>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}

      <YieldEstimator cropKey={cropKey} />

      {!risksOpen ? (
        <Button type="button" variant="outline" size="sm" onClick={() => setRisksOpen(true)}>
          <Bug className="h-4 w-4" aria-hidden="true" />
          {t('planning.risks.view')}
        </Button>
      ) : (
        <CollapsibleSection
          defaultOpen
          title={t('planning.risks.title')}
          icon={<Bug className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />}
        >
          {pestsQuery.isPending ? (
            <InlineSkeleton lines={3} />
          ) : null}
          {pestsQuery.isError ? (
            <p className="text-sm text-muted-foreground">{t('planning.risks.unavailable')}</p>
          ) : null}
          {pests ? (
            <div className="space-y-4">
              <div>
                <h4 className="text-sm font-semibold">{t('planning.risks.pestsTitle')}</h4>
                <ul className="mt-2 space-y-3">
                  {pests.pests.map((pest) => (
                    <li key={pest.name} className="flex gap-3">
                      <PestImage
                        pestNameEn={pest.name}
                        cropKey={cropKey}
                        alt={bn ? pest.nameBn : pest.name}
                        className="h-14 w-14"
                      />
                      <div className="min-w-0">
                      <p className="text-sm font-medium">{bn ? pest.nameBn : pest.name}</p>
                      <p className="text-xs font-medium text-primary">
                        {t('planning.risks.attackWindow')}: {bn ? pest.windowBn : pest.window}
                      </p>
                      <p className="text-xs leading-5 text-muted-foreground">{bn ? pest.noteBn : pest.note}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="flex items-center gap-1.5 text-sm font-semibold">
                  <CloudSun className="h-4 w-4 text-primary" aria-hidden="true" />
                  {t('planning.risks.weatherTitle')}
                </h4>
                <ul className="mt-2 space-y-2">
                  {pests.weatherRisks.map((risk) => (
                    <li key={risk.type} className="flex items-start gap-3 text-xs leading-5">
                      <RiskPhoto
                        type={risk.type}
                        alt={t(`riskType.${risk.type}`)}
                        className="h-11 w-14 shrink-0 rounded-lg"
                      />
                      <span>
                        <span className="font-semibold">{t(`riskType.${risk.type}`)}: </span>
                        <span className="text-muted-foreground">{bn ? risk.noteBn : risk.note}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <p className="flex gap-1.5 text-xs leading-5 text-muted-foreground">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {t('planning.risks.officerNote')}
              </p>
            </div>
          ) : null}
        </CollapsibleSection>
      )}
    </div>
  );
}
