import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import {
  useCreditReadiness,
  useCropYield,
  useFarm,
  useFarmNdvi,
  useMarketCrops,
  useOfficerContact,
  useRisk,
} from '@/api/hooks';
import type { FarmCropEntry, MarketCropSummary } from '@/api/types';
import { displayCrops } from '@/lib/crops';
import { estimateYield, type LandUnit } from '@/lib/yieldEstimate';
import { formatDate, formatNumber, formatPhone } from '@/lib/utils';
import { soilTypeLabel, waterSourceLabel } from '@/lib/labels';
import { usePageTitle } from '@/hooks/usePageTitle';

/**
 * Farm report (খামার রিপোর্ট) — a print-optimised one-page summary the farmer
 * can save as PDF through the browser print dialog (phone: Share → Print, or
 * the button below) and hand to an officer or attach to a loan application.
 * Every figure is real app data with its source/date label; sections without
 * data say so honestly instead of inventing numbers.
 */

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="report-section mt-5">
      <h2 className="border-b-2 border-primary/60 pb-1 text-base font-bold">{title}</h2>
      <div className="mt-2 text-sm">{children}</div>
    </section>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 border-b border-border/50 py-1 last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}

/** Match a farm crop entry to a market summary by catalog key or name. */
export function matchMarketCrop(
  entryName: string,
  summaries: MarketCropSummary[],
): MarketCropSummary | null {
  const name = entryName.trim().toLowerCase();
  if (!name) return null;
  return (
    summaries.find(
      (s) =>
        s.key.toLowerCase() === name ||
        s.catalogKey?.toLowerCase() === name ||
        s.nameEn.toLowerCase() === name ||
        s.nameBn === entryName.trim(),
    ) ?? null
  );
}

function CropYieldLine({ cropKey, entry }: { cropKey: string; entry: FarmCropEntry }) {
  const { t, i18n } = useTranslation();
  const query = useCropYield(cropKey);
  const info = query.data;
  if (!info?.available || info.variants.length === 0) return null;
  const variant = info.variants[0];
  const unit: LandUnit =
    entry.areaUnit === 'bigha' ? 'bigha' : 'decimal';
  const estimate =
    entry.areaValue && entry.areaValue > 0
      ? estimateYield({
          kgPerAcre: variant.kgPerAcre,
          bandPercent: info.bandPercent,
          amount: entry.areaValue,
          unit,
        })
      : null;
  return (
    <p className="mt-1 text-xs text-muted-foreground">
      {t('report.yieldLine', {
        variant: i18n.language === 'en' ? variant.nameEn : variant.nameBn,
        kg: formatNumber(variant.kgPerAcre, i18n.language),
        year: info.sourceYear,
      })}
      {estimate
        ? ` · ${t('report.yieldEstimate', {
            low: formatNumber(estimate.maundLow, i18n.language, { maximumFractionDigits: 1 }),
            high: formatNumber(estimate.maundHigh, i18n.language, { maximumFractionDigits: 1 }),
          })}`
        : ''}
      {` — ${t('yield.disclaimer')}`}
    </p>
  );
}

export default function FarmReportPage() {
  const { farmId } = useParams();
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  usePageTitle(t('report.title'));

  const farmQuery = useFarm(farmId);
  const riskQuery = useRisk(farmId);
  const marketQuery = useMarketCrops();
  const ndviQuery = useFarmNdvi(farmId, true);
  const officerQuery = useOfficerContact(farmId);
  const creditQuery = useCreditReadiness(farmId, true);

  if (farmQuery.isPending) return <PageSkeleton />;
  if (farmQuery.error || !farmQuery.data) {
    return <ErrorState onRetry={() => farmQuery.refetch()} />;
  }
  const farm = farmQuery.data;
  const crops = displayCrops(farm);
  const summaries = marketQuery.data?.crops ?? [];
  const risks = riskQuery.data?.risks ?? [];
  const ndvi = ndviQuery.data;
  const latestNdvi =
    ndvi?.available && ndvi.observations.length > 0
      ? ndvi.observations[ndvi.observations.length - 1]
      : null;
  const officers = officerQuery.data ?? [];
  const upcoming = crops
    .filter((c) => c.entry.nextTask)
    .sort((a, b) => a.entry.nextTask!.date.localeCompare(b.entry.nextTask!.date));

  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
        <Button asChild variant="ghost" size="sm" className="-ms-2">
          <Link to={`/app/farms/${farm.id}`}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t('report.backToFarm')}
          </Link>
        </Button>
        <Button onClick={() => window.print()} className="min-h-11">
          <Printer className="h-4 w-4" aria-hidden="true" />
          {t('report.printButton')}
        </Button>
      </div>
      <p className="no-print mb-4 text-sm text-muted-foreground">{t('report.printHint')}</p>

      <article className="print-report rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7">
        <div className="border-b-4 border-primary/70 pb-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            AgroMind Climate Coach
          </p>
          <h1 className="mt-1 text-2xl font-bold">
            {t('report.title')} — {farm.name}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t('report.generatedOn', { date: formatDate(new Date(), lang) })}
          </p>
        </div>

        <Section title={t('report.farmSection')}>
          <Row label={t('report.farmer')} value={farm.ownerName ?? '—'} />
          <Row
            label={t('report.location')}
            value={`${farm.upazila}, ${farm.district}`}
          />
          <Row
            label={t('report.area')}
            value={
              farm.sizeInDecimal
                ? t('report.areaDecimal', {
                    amount: formatNumber(farm.sizeInDecimal, lang),
                  })
                : t('report.noData')
            }
          />
          <Row label={t('report.soil')} value={soilTypeLabel(t, farm.soilType, t('report.noData'))} />
          {farm.soilTest?.ph ? (
            <Row
              label={t('report.soilPh')}
              value={`${formatNumber(farm.soilTest.ph, lang)}${
                farm.soilTest.testedAt
                  ? ` (${formatDate(farm.soilTest.testedAt, lang)})`
                  : ''
              }`}
            />
          ) : null}
          {farm.soilTest?.sourceNote ? (
            <Row label={t('report.soilSource')} value={farm.soilTest.sourceNote} />
          ) : null}
          <Row label={t('report.water')} value={waterSourceLabel(t, farm.waterSource, t('report.noData'))} />
        </Section>

        <Section title={t('report.cropsSection')}>
          {crops.length === 0 ? (
            <p className="text-muted-foreground">{t('report.noData')}</p>
          ) : (
            crops.map(({ entry }, index) => {
              const market = matchMarketCrop(entry.name, summaries);
              return (
                <div
                  key={`${entry.name}-${index}`}
                  className="border-b border-border/50 py-2 last:border-0"
                >
                  <p className="font-semibold">
                    {entry.name}
                    {entry.variety ? ` (${entry.variety})` : ''}
                    {entry.stage ? ` · ${t(`cropStage.${entry.stage}`)}` : ''}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {entry.plantingDate
                      ? `${t('report.sowing')}: ${formatDate(entry.plantingDate, lang)}`
                      : ''}
                    {entry.expectedHarvestDate
                      ? ` · ${t('report.harvest')}: ${formatDate(entry.expectedHarvestDate, lang)}`
                      : ''}
                    {entry.areaValue
                      ? ` · ${t('report.cropArea', {
                          amount: formatNumber(entry.areaValue, lang),
                          unit: t(`yield.unit${entry.areaUnit === 'bigha' ? 'Bigha' : 'Decimal'}`),
                        })}`
                      : ''}
                  </p>
                  {market?.latestPrice ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t('report.marketLine', {
                        item: lang === 'en' ? market.latestPrice.item : market.latestPrice.itemBn,
                        low: formatNumber(market.latestPrice.low, lang),
                        high: formatNumber(market.latestPrice.high, lang),
                        unit: market.latestPrice.unit,
                        date: formatDate(market.latestPrice.priceDate, lang),
                        source: market.latestPrice.source,
                      })}
                    </p>
                  ) : null}
                  {market ? <CropYieldLine cropKey={market.key} entry={entry} /> : null}
                </div>
              );
            })
          )}
          <p className="mt-2 text-xs text-muted-foreground">{t('report.marketNote')}</p>
        </Section>

        <Section title={t('report.riskSection')}>
          {risks.length === 0 ? (
            <p className="text-muted-foreground">{t('report.noData')}</p>
          ) : (
            <>
              {risks.map((risk) => (
                <Row
                  key={risk.riskType}
                  label={t(`riskType.${risk.riskType}`)}
                  value={t(`riskLevel.${risk.level}`)}
                />
              ))}
              {riskQuery.data?.computedAt ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  {t('report.riskComputed', {
                    date: formatDate(riskQuery.data.computedAt, lang),
                  })}
                </p>
              ) : null}
            </>
          )}
        </Section>

        <Section title={t('report.tasksSection')}>
          {upcoming.length === 0 ? (
            <p className="text-muted-foreground">{t('report.noData')}</p>
          ) : (
            upcoming.map(({ entry }, index) => (
              <Row
                key={`${entry.name}-task-${index}`}
                label={`${entry.name} — ${t(`cropTask.${entry.nextTask!.type}`)}`}
                value={formatDate(entry.nextTask!.date, lang)}
              />
            ))
          )}
        </Section>

        <Section title={t('report.ndviSection')}>
          {latestNdvi ? (
            <>
              <Row
                label={t('report.ndviLatest')}
                value={`${formatNumber(latestNdvi.ndvi, lang, { maximumFractionDigits: 2 })} (${formatDate(latestNdvi.date, lang)})`}
              />
              <p className="mt-1 text-xs text-muted-foreground">
                {t('report.ndviSource', { source: ndvi!.sourceName })}
              </p>
            </>
          ) : (
            <p className="text-muted-foreground">{t('report.noData')}</p>
          )}
        </Section>

        <Section title={t('report.creditSection')}>
          {creditQuery.data ? (
            <>
              <Row
                label={t('report.creditScore')}
                value={`${formatNumber(creditQuery.data.score, lang)} / ${formatNumber(creditQuery.data.maxScore, lang)} · ${t(`credit.band.${creditQuery.data.band}`)}`}
              />
              {creditQuery.data.components.map((component) => (
                <Row
                  key={component.key}
                  label={t(`credit.component.${component.key}`)}
                  value={`${formatNumber(component.points, lang)}/${formatNumber(component.maxPoints, lang)}`}
                />
              ))}
              <p className="mt-1 text-xs text-muted-foreground">{t('report.creditNote')}</p>
            </>
          ) : (
            <p className="text-muted-foreground">{t('report.noData')}</p>
          )}
        </Section>

        <Section title={t('report.officerSection')}>
          {officers.length === 0 ? (
            <p className="text-muted-foreground">{t('report.noData')}</p>
          ) : (
            officers.map((officer) => (
              <Row
                key={officer.id}
                label={officer.name}
                value={officer.phone ? formatPhone(officer.phone) : t('report.noData')}
              />
            ))
          )}
        </Section>

        <div className="mt-6 border-t border-border pt-3 text-xs text-muted-foreground">
          <p>{t('report.footerNote')}</p>
          <p className="mt-1">AgroMind Climate Coach · https://agromind-climate-coach.vercel.app</p>
        </div>
      </article>
    </div>
  );
}
