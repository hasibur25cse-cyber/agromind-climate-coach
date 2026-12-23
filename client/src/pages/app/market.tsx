import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Globe2,
  History,
  Info,
  LineChart,
  MapPin,
  Scale,
  Ship,
  Search,
  Sprout,
  Star,
  Tag,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { InlineSkeleton, PageHeader } from '@/components/common/States';
import { CollapsibleSection } from '@/components/common/CollapsibleSection';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useMarketCrop, useMarketCrops, useMarketWatchlist, useToggleWatch } from '@/api/hooks';
import { useToast } from '@/providers/ToastProvider';
import type {
  MarketBilingualText,
  MarketCropDetail,
  MarketCropSummary,
  MarketLatestPrice,
  MarketPriceEntry,
  MarketPriceHistoryPoint,
} from '@/api/types';
import { cn, formatDate, formatNumber } from '@/lib/utils';
import { marketUnitLabel } from '@/lib/labels';
import { MarketForecastCard } from '@/components/domain/viz/InsightsCards';
import { EXPORT_CHECKLIST, EXPORT_CHECKLIST_STORAGE_KEY } from '@/lib/exportChecklist';
import { ShareButtons } from '@/components/common/ShareButtons';
import { ListenButton } from '@/components/common/ListenButton';
import { usePageTitle } from '@/hooks/usePageTitle';

/**
 * Crop Market tab (Round 2, Phase B1 — plan point 1).
 *
 * Honesty rules enforced by the API and kept by this UI:
 * - every price is shown with its source, the date printed by the source,
 *   its unit and its market level;
 * - crops with no published board price show "no price" plus seasonal
 *   notes — never an invented number;
 * - the 2–3 month outlook is always badged as an ESTIMATE with the
 *   disclaimer next to it;
 * - the price-history chart plots only real published board points, each
 *   keeping its source and date (tooltip) — it starts from a single
 *   stamped point and grows by one point per approved weekly refresh.
 */

function pick(text: MarketBilingualText, language: string): string {
  return language === 'en' ? text.en : text.bn;
}

/**
 * Whole days between a board price date (YYYY-MM-DD) and today, in local
 * time. Negative when the board date is in the future; null when the date
 * cannot be parsed (age then simply is not shown — never guessed).
 */
export function priceAgeDays(priceDate: string, now: Date = new Date()): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(priceDate);
  if (!match) return null;
  const board = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(board.getTime())) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((today.getTime() - board.getTime()) / 86_400_000);
}

/** "২৮ দিন আগের বোর্ড" — the age of a board price, next to its date. */
function PriceAge({ priceDate, language }: { priceDate: string; language: string }) {
  const { t } = useTranslation();
  const age = priceAgeDays(priceDate);
  if (age === null) return null;
  const label =
    age < 0
      ? t('market.tab.priceAgeFuture')
      : age === 0
        ? t('market.tab.priceAgeToday')
        : t('market.tab.priceAgeDays', { days: formatNumber(age, language) });
  return <span className="font-semibold"> ({label})</span>;
}

function cropName(crop: { nameEn: string; nameBn: string }, language: string): string {
  return language === 'en' ? crop.nameEn : crop.nameBn;
}

function PriceRange({
  low,
  high,
  unit,
  language,
  className,
}: {
  low: number;
  high: number;
  unit: string;
  language: string;
  className?: string;
}) {
  return (
    <span className={cn('font-bold', className)}>
      ৳{formatNumber(low, language)}–{formatNumber(high, language)}
      <span className="ms-1 text-xs font-medium text-muted-foreground">
        / {marketUnitLabel(unit, language)}
      </span>
    </span>
  );
}

function DemandBadge({ level }: { level: MarketCropSummary['demandNow']['level'] }) {
  const { t } = useTranslation();
  return (
    <Badge variant={level === 'high' ? 'default' : 'secondary'}>
      {t('market.tab.demandNow')}: {t(`market.tab.demandLevel.${level}`)}
    </Badge>
  );
}

/** One labelled খুচরা/পাইকারি row; missing level = honest unavailable. */
function LevelPriceRow({
  level,
  price,
  language,
  large = false,
}: {
  level: 'retail' | 'wholesale';
  price: MarketLatestPrice | null;
  language: string;
  large?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <Badge variant={level === 'retail' ? 'default' : 'secondary'}>
        {t(`market.tab.${level}`)}
      </Badge>
      {price ? (
        <PriceRange
          low={price.low}
          high={price.high}
          unit={price.unit}
          language={language}
          className={large ? 'text-2xl' : 'text-lg'}
        />
      ) : (
        <span className="text-sm font-semibold text-muted-foreground">
          {t('market.tab.priceUnavailable')}
        </span>
      )}
    </div>
  );
}

function PriceEntryRow({ entry, language }: { entry: MarketPriceEntry; language: string }) {
  const { t } = useTranslation();
  return (
    <li className="border-b border-border/60 py-3 last:border-b-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-semibold">{language === 'en' ? entry.item : entry.itemBn}</span>
        <PriceRange low={entry.priceLow} high={entry.priceHigh} unit={entry.unit} language={language} />
      </div>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">
        <Badge variant="outline" className="me-1.5">
          {t(`market.tab.${entry.marketLevel}`)}
        </Badge>
        {entry.market} · {t('market.tab.priceAsOf')}: {formatDate(entry.priceDate, language)}
        <PriceAge priceDate={entry.priceDate} language={language} /> ·{' '}
        <a
          href={entry.sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="underline decoration-dotted underline-offset-2"
        >
          {entry.source}
        </a>
      </p>
      {entry.note ? <p className="mt-1 text-xs leading-5 text-muted-foreground">{entry.note}</p> : null}
    </li>
  );
}

interface HistoryDatum {
  label: string;
  low: number;
  high: number;
  mid: number;
  band: [number, number];
  point: MarketPriceHistoryPoint;
}

function HistoryTooltip({
  active,
  payload,
  language,
}: {
  active?: boolean;
  payload?: Array<{ payload: HistoryDatum }>;
  language: string;
}) {
  const { t } = useTranslation();
  if (!active || !payload?.length) return null;
  const { point } = payload[0].payload;
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs leading-5 shadow-sm">
      <p className="font-semibold">{formatDate(point.priceDate, language)}</p>
      <p>
        ৳{formatNumber(point.low, language)}–{formatNumber(point.high, language)} /{' '}
        {marketUnitLabel(point.unit, language)}
      </p>
      <p className="text-muted-foreground">
        {t(`market.tab.${point.marketLevel}`)} · {point.market}
      </p>
      <p className="text-muted-foreground">{point.source}</p>
    </div>
  );
}

/**
 * Headline price history: the published low–high band with its midpoint
 * line. With a single point (the seed state) the line is one visible dot —
 * the card's note explains that weekly points will grow it.
 */
function PriceHistoryChart({
  points,
  language,
}: {
  points: MarketPriceHistoryPoint[];
  language: string;
}) {
  const { t } = useTranslation();
  const data: HistoryDatum[] = points.map((point) => ({
    label: formatDate(point.priceDate, language, { day: 'numeric', month: 'short', year: '2-digit' }),
    low: point.low,
    high: point.high,
    mid: (point.low + point.high) / 2,
    band: [point.low, point.high],
    point,
  }));

  return (
    <div className="h-[220px] w-full" role="img" aria-label={t('market.tab.historyTitle')}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
          <CartesianGrid stroke="hsl(var(--border))" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="label"
            minTickGap={24}
            tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
            stroke="hsl(var(--border))"
          />
          <YAxis
            tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
            stroke="hsl(var(--border))"
            domain={[
              (dataMin: number) => Math.max(0, Math.floor(dataMin * 0.9)),
              (dataMax: number) => Math.ceil(dataMax * 1.1),
            ]}
            tickFormatter={(value: number) => formatNumber(value, language)}
          />
          <Tooltip content={<HistoryTooltip language={language} />} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Area
            dataKey="band"
            name={t('market.tab.historyRange')}
            stroke="hsl(var(--primary))"
            strokeOpacity={0.35}
            fill="hsl(var(--primary))"
            fillOpacity={0.15}
          />
          <Line
            dataKey="mid"
            name={t('market.tab.historyMidpoint')}
            type="monotone"
            stroke="hsl(var(--primary))"
            strokeWidth={2}
            dot={{ r: 3.5, fill: 'hsl(var(--primary))' }}
            activeDot={{ r: 5 }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

function CropCard({
  crop,
  onSelect,
  watching,
  onToggleWatch,
}: {
  crop: MarketCropSummary;
  onSelect: (key: string) => void;
  watching: boolean;
  onToggleWatch: (cropKey: string, watching: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  return (
    <Card className="relative overflow-hidden">
      <button
        type="button"
        aria-pressed={watching}
        aria-label={`${watching ? t('extras.watching') : t('extras.watch')}: ${cropName(crop, language)}`}
        title={watching ? t('extras.watching') : t('extras.watch')}
        onClick={() => onToggleWatch(crop.key, watching)}
        className="absolute end-2 top-2 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-card/90 shadow-sm ring-1 ring-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Star
          className={watching ? 'h-5 w-5 fill-primary text-primary' : 'h-5 w-5 text-muted-foreground'}
          aria-hidden="true"
        />
      </button>
      <button
        type="button"
        onClick={() => onSelect(crop.key)}
        className="block w-full text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`${cropName(crop, language)} — ${t('market.tab.viewDetails')}`}
      >
        {crop.imageSlug ? (
          <img
            src={`/images/crops/${crop.imageSlug}.jpg`}
            alt={cropName(crop, language)}
            className="h-36 w-full object-cover"
            loading="lazy"
          />
        ) : null}
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center justify-between gap-2 text-base">
            {cropName(crop, language)}
            <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2.5">
          <div className="space-y-1.5">
            <LevelPriceRow level="retail" price={crop.retailPrice} language={language} />
            <LevelPriceRow level="wholesale" price={crop.wholesalePrice} language={language} />
          </div>
          {crop.retailPrice || crop.wholesalePrice ? (
            <p className="text-xs leading-5 text-muted-foreground">
              {(crop.retailPrice ?? crop.wholesalePrice)!.market} ·{' '}
              {formatDate((crop.retailPrice ?? crop.wholesalePrice)!.priceDate, language)}
              <PriceAge
                priceDate={(crop.retailPrice ?? crop.wholesalePrice)!.priceDate}
                language={language}
              />{' '}
              ·{' '}
              {(crop.retailPrice ?? crop.wholesalePrice)!.source}
            </p>
          ) : (
            <p className="text-xs leading-5 text-muted-foreground">{t('market.tab.noPrice')}</p>
          )}
          <DemandBadge level={crop.demandNow.level} />
        </CardContent>
      </button>
    </Card>
  );
}

function CropDetail({ detail, onBack }: { detail: MarketCropDetail; onBack: () => void }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const price = detail.retailPrice ?? detail.wholesalePrice;
  const estimate = detail.estimate;

  return (
    <div>
      <Button type="button" variant="ghost" size="sm" onClick={onBack} className="mb-4 -ms-2">
        <ArrowLeft className="me-1.5 h-4 w-4" aria-hidden="true" />
        {t('market.tab.backToList')}
      </Button>

      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center">
        {detail.imageSlug ? (
          <img
            src={`/images/crops/${detail.imageSlug}.jpg`}
            alt={cropName(detail, language)}
            className="h-32 w-full rounded-2xl object-cover sm:w-48"
          />
        ) : null}
        <div>
          <h2 className="text-2xl font-bold">{cropName(detail, language)}</h2>
          {price ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <ShareButtons
                title={`${t('share.marketTitle')}: ${cropName(detail, language)}`}
                body={`৳${price.low === price.high ? formatNumber(price.low, language) : `${formatNumber(price.low, language)}–${formatNumber(price.high, language)}`}/${marketUnitLabel(price.unit, language)} · ${price.market} · ${t('market.tab.priceAsOf')}: ${formatDate(price.priceDate, language)} · ${t('common.source')}: ${price.source}`}
              />
              <ListenButton
                text={`${cropName(detail, language)}. ৳${price.low === price.high ? formatNumber(price.low, language) : `${formatNumber(price.low, language)}–${formatNumber(price.high, language)}`}/${marketUnitLabel(price.unit, language)}. ${price.market}. ${t('market.tab.priceAsOf')}: ${formatDate(price.priceDate, language)}. ${t('common.source')}: ${price.source}.`}
              />
            </div>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-2">
            <DemandBadge level={detail.demandNow.level} />
            {estimate ? (
              <Badge variant="outline">
                <LineChart className="me-1 h-3.5 w-3.5" aria-hidden="true" />
                {t('market.tab.estimateBadge')}
              </Badge>
            ) : null}
          </div>
        </div>
      </div>

      {/* Current price — always visible when a published price exists */}
      <Card className="mb-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Banknote className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('market.tab.currentPrice')}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-2">
            <LevelPriceRow level="retail" price={detail.retailPrice} language={language} large />
            <LevelPriceRow level="wholesale" price={detail.wholesalePrice} language={language} large />
          </div>
          {price ? (
            <div className="space-y-1">
              {[detail.retailPrice, detail.wholesalePrice]
                .filter((entry): entry is MarketLatestPrice => entry !== null)
                .map((entry) => (
                  <p key={entry.marketLevel} className="text-sm leading-6 text-muted-foreground">
                    {t(`market.tab.${entry.marketLevel}`)}: {language === 'en' ? entry.item : entry.itemBn} ·{' '}
                    {entry.market} · {t('market.tab.priceAsOf')}: {formatDate(entry.priceDate, language)}
                    <PriceAge priceDate={entry.priceDate} language={language} /> ·{' '}
                    <a href={entry.sourceUrl} target="_blank" rel="noreferrer" className="underline decoration-dotted underline-offset-2">
                      {entry.source}
                    </a>
                  </p>
                ))}
            </div>
          ) : (
            <p className="text-sm font-semibold">{t('market.tab.noPrice')}</p>
          )}
          <p className="text-xs font-semibold leading-5 text-muted-foreground">
            {t('market.tab.honestyLine')}
          </p>
          {detail.priceFormNote ? (
            <Alert variant="info">
              <p className="text-sm leading-6">{pick(detail.priceFormNote, language)}</p>
            </Alert>
          ) : null}
        </CardContent>
      </Card>

      {/* Price history — real published points only; grows weekly.
          Hidden entirely for crops with no published board price. */}
      {detail.priceHistory.length > 0 ? (
        <Card className="mb-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-5 w-5 text-primary" aria-hidden="true" />
              {t('market.tab.historyTitle')}
            </CardTitle>
            <CardDescription>{t('market.tab.historyDesc')}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <PriceHistoryChart points={detail.priceHistory} language={language} />
            {detail.priceHistory.length === 1 ? (
              <p className="text-sm leading-6 text-muted-foreground">
                {t('market.tab.historySingleNote')}
              </p>
            ) : null}
            <p className="text-xs leading-5 text-muted-foreground">{t('market.tab.historyNote')}</p>
          </CardContent>
        </Card>
      ) : null}

      <MarketForecastCard cropKey={detail.key} />

      {/* Estimate — prominently labelled, never presented as a forecast */}
      {estimate ? (
        <Card className="mb-4 border-warning/40">
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2 text-base">
              <TrendingUp className="h-5 w-5 text-warning" aria-hidden="true" />
              {t('market.tab.estimateTitle')}
              <Badge variant="warning">{t('market.tab.estimateBadge')}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Alert variant="warning">
              <p className="text-sm leading-6">{t('market.tab.estimateDisclaimer')}</p>
            </Alert>
            <p className="text-xs text-muted-foreground">
              {t('market.tab.estimateBase', { date: formatDate(estimate.basePrice.priceDate, language) })} ·{' '}
              {t('market.tab.confidence')}:{' '}
              {t(estimate.confidence === 'medium' ? 'market.tab.confidenceMedium' : 'market.tab.confidenceLow')}
            </p>
            <ul className="divide-y divide-border/60">
              {estimate.horizons.map((horizon) => (
                <li key={horizon.monthsAhead} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="text-sm font-semibold">
                    {t('market.tab.monthsAhead', { count: horizon.monthsAhead })}
                    <span className="ms-2 text-xs font-medium text-muted-foreground">
                      {t(`market.tab.direction.${horizon.direction}`)}
                    </span>
                  </span>
                  <PriceRange low={horizon.low} high={horizon.high} unit={horizon.unit} language={language} />
                </li>
              ))}
            </ul>
            <CollapsibleSection
              title={t('market.tab.methodTitle')}
              icon={<Info className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
            >
              <p className="text-sm leading-6 text-muted-foreground">{estimate.methodNote}</p>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">{estimate.seasonalBasis}</p>
            </CollapsibleSection>
          </CardContent>
        </Card>
      ) : null}

      {/* Demand now + availability */}
      <Card className="mb-4">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <MapPin className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('market.tab.demandNow')} · {t('market.tab.availability')}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-6">
          <p>{pick(detail.demandNow.note, language)}</p>
          <p className="text-muted-foreground">{pick(detail.availabilityNote, language)}</p>
        </CardContent>
      </Card>

      <div className="space-y-3">
        {detail.priceEntries.length > 0 || detail.relatedEntries.length > 0 ? (
          <CollapsibleSection
            title={t('market.tab.priceHistory')}
            description={t('market.tab.priceHistoryDesc')}
            icon={<Banknote className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
          >
            {detail.priceEntries.length > 0 ? (
              <ul>
                {detail.priceEntries.map((entry, index) => (
                  <PriceEntryRow key={`${entry.item}-${entry.marketLevel}-${entry.priceDate}-${index}`} entry={entry} language={language} />
                ))}
              </ul>
            ) : null}
            {detail.relatedEntries.length > 0 ? (
              <div className="mt-4">
                <h3 className="text-sm font-semibold">{t('market.tab.relatedProducts')}</h3>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">{t('market.tab.relatedNote')}</p>
                <ul>
                  {detail.relatedEntries.map((entry, index) => (
                    <PriceEntryRow key={`${entry.item}-${entry.marketLevel}-${index}`} entry={entry} language={language} />
                  ))}
                </ul>
              </div>
            ) : null}
            {detail.excludedEntriesNote ? (
              <Alert variant="warning" className="mt-4">
                <p className="text-sm font-semibold">{t('market.tab.excludedNote')}</p>
                <p className="mt-1 text-sm leading-6">{pick(detail.excludedEntriesNote, language)}</p>
              </Alert>
            ) : null}
          </CollapsibleSection>
        ) : null}

        <CollapsibleSection
          title={t('market.tab.demandSection')}
          icon={<MapPin className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
        >
          <h3 className="text-sm font-semibold">{t('market.tab.regionalDemand')}</h3>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{pick(detail.regionalDemand, language)}</p>
          <h3 className="mt-4 text-sm font-semibold">{t('market.tab.nationalDemand')}</h3>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{pick(detail.nationalDemand, language)}</p>
        </CollapsibleSection>

        <CollapsibleSection
          title={t('market.tab.exportTitle')}
          icon={<Globe2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
        >
          {detail.exportInfo.group ? (
            <p className="text-sm leading-6">
              <span className="font-semibold">{t('market.tab.exportGroup')}:</span> {detail.exportInfo.group} —{' '}
              {t('market.tab.exportGroupValue', { year: detail.exportInfo.fiscalYear })}: US$
              {detail.exportInfo.groupValueUSD != null
                ? formatNumber(detail.exportInfo.groupValueUSD, language)
                : '—'}
            </p>
          ) : null}
          <h3 className="mt-3 text-sm font-semibold">{t('market.tab.exportGeneral')}</h3>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            {pick(detail.exportInfo.generalNote, language)}
          </p>
          <h3 className="mt-4 text-sm font-semibold">{t('market.tab.exportDestinations')}</h3>
          <ul className="mt-1 list-disc space-y-1 ps-5 text-sm leading-6 text-muted-foreground">
            {detail.exportInfo.topDestinations.map((destination) => (
              <li key={destination.country}>
                {destination.country}
                {destination.valueUSD != null ? ` — US$${formatNumber(destination.valueUSD, language)}` : ''}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs leading-5 text-muted-foreground">
            {t('market.tab.exportSource')}: {detail.exportInfo.source}
          </p>
        </CollapsibleSection>

        <CollapsibleSection
          title={t('market.tab.importTitle')}
          icon={<Ship className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
        >
          <p className="text-sm leading-6">
            <span className="font-semibold">{t('market.tab.importLevelLabel')}:</span>{' '}
            {t(
              detail.importInfo.level === 'high'
                ? 'market.tab.importLevelHigh'
                : detail.importInfo.level === 'partial'
                  ? 'market.tab.importLevelPartial'
                  : detail.importInfo.level === 'low'
                    ? 'market.tab.importLevelLow'
                    : 'market.tab.importLevelNone',
            )}
          </p>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            {pick(detail.importInfo.note, language)}
          </p>
          <p className="mt-3 text-xs leading-5 text-muted-foreground">
            {t('market.tab.importSourceLabel')}: {detail.importInfo.source}
          </p>
        </CollapsibleSection>

        <CollapsibleSection
          title={t('market.tab.costTitle')}
          icon={<Scale className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
        >
          {detail.costAnchor.available ? (
            <>
              {detail.costAnchor.indicativeMargin ? (
                <div className="mb-4 rounded-xl border border-border/70 bg-muted/40 p-3">
                  <p className="text-sm font-semibold">{t('market.tab.profitTitle')}</p>
                  <p className="mt-1 text-sm leading-6">{detail.costAnchor.indicativeMargin.figure}</p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {detail.costAnchor.indicativeMargin.source} · {detail.costAnchor.indicativeMargin.yearLabel}.{' '}
                    {detail.costAnchor.indicativeMargin.caution}
                  </p>
                </div>
              ) : null}
              <h3 className="text-sm font-semibold">{t('market.tab.anchorsTitle')}</h3>
              <ul className="mt-2 space-y-3">
                {detail.costAnchor.anchors.map((anchor) => (
                  <li key={anchor.item} className="text-sm leading-6">
                    <span className="font-semibold">{anchor.item}</span>
                    {anchor.yearLabel ? <span className="text-muted-foreground"> ({anchor.yearLabel})</span> : null}
                    <br />
                    {anchor.figure}
                    <br />
                    <span className="text-xs text-muted-foreground">
                      {anchor.source}. {anchor.caution}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <p className="text-sm leading-6 text-muted-foreground">{t('market.tab.costNone')}</p>
              {detail.costAnchor.anchors.map((anchor) => (
                <p key={anchor.item} className="mt-2 text-xs leading-5 text-muted-foreground">
                  {anchor.figure} ({anchor.source})
                </p>
              ))}
            </>
          )}
        </CollapsibleSection>

        <CollapsibleSection
          title={t('market.tab.seasonalityTitle')}
          icon={<Sprout className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
        >
          <p className="text-sm leading-6">{pick(detail.seasonality.direction, language)}</p>
          {detail.seasonality.verifiedSeries ? (
            <>
              <h3 className="mt-4 text-sm font-semibold">{t('market.tab.verifiedSeries')}</h3>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">{detail.seasonality.verifiedSeries}</p>
            </>
          ) : null}
          <p className="mt-4 text-xs leading-5 text-muted-foreground">{detail.seasonality.basis}</p>
        </CollapsibleSection>
      </div>
    </div>
  );
}

/**
 * Export-readiness checklist (Round 4 Track D point 11): collapsed section
 * on the market list view. Ticks live only in this browser's localStorage
 * — no server state. Items are source-labelled general guidance.
 */
function ExportChecklistSection() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === 'en' ? 'en' : 'bn';
  const [checked, setChecked] = useState<Record<string, boolean>>(() => {
    try {
      const raw = window.localStorage.getItem(EXPORT_CHECKLIST_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(EXPORT_CHECKLIST_STORAGE_KEY, JSON.stringify(checked));
    } catch {
      // Storage unavailable (private mode) — ticks simply do not persist.
    }
  }, [checked]);

  const done = EXPORT_CHECKLIST.filter((item) => checked[item.key]).length;

  return (
    <CollapsibleSection
      className="mt-6"
      title={t('market.exportChecklist.title')}
      description={t('market.exportChecklist.subtitle')}
      icon={<Globe2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
    >
      <p className="mb-3 text-sm font-semibold">
        {t('market.exportChecklist.progress', { done, total: EXPORT_CHECKLIST.length })}
      </p>
      <ul className="space-y-3">
        {EXPORT_CHECKLIST.map((item) => (
          <li key={item.key}>
            <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-border/70 px-3.5 py-3">
              <input
                type="checkbox"
                className="mt-1 h-5 w-5 shrink-0 accent-[hsl(var(--primary))]"
                checked={Boolean(checked[item.key])}
                onChange={(event) =>
                  setChecked((prev) => ({ ...prev, [item.key]: event.target.checked }))
                }
              />
              <span className="min-w-0 text-sm leading-6">
                <span className="block font-semibold">{item.title[lang]}</span>
                <span className="block text-muted-foreground">{item.body[lang]}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{item.source[lang]}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <Alert variant="warning" className="mt-4">
        <p className="text-sm leading-6">{t('market.exportChecklist.disclaimer')}</p>
      </Alert>
    </CollapsibleSection>
  );
}

export default function MarketPage() {
  const { t, i18n } = useTranslation();
  usePageTitle(t('market.tab.title'));
  const { toast } = useToast();
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [cropSearch, setCropSearch] = useState('');
  const [favouritesOnly, setFavouritesOnly] = useState(false);
  const listQuery = useMarketCrops();
  const watchlistQuery = useMarketWatchlist();
  const toggleWatch = useToggleWatch();
  const watchedKeys = new Set(watchlistQuery.data?.cropKeys ?? []);
  const handleToggleWatch = async (cropKey: string, watching: boolean) => {
    try {
      await toggleWatch.mutateAsync({ cropKey, watching });
    } catch {
      toast({ description: t('extras.watchError'), variant: 'warning' });
    }
  };
  const visibleCrops = (listQuery.data?.crops ?? []).filter((crop) => {
    if (favouritesOnly && !watchedKeys.has(crop.key)) return false;
    const needle = cropSearch.trim().toLowerCase();
    return (
      !needle ||
      crop.nameEn.toLowerCase().includes(needle) ||
      crop.nameBn.includes(cropSearch.trim()) ||
      crop.key.toLowerCase().includes(needle)
    );
  });
  const detailQuery = useMarketCrop(selectedKey);

  return (
    <div className="mx-auto w-full max-w-5xl">
      <PageHeader
        title={t('market.tab.title')}
        description={t('market.tab.subtitle')}
        icon={Tag}
        iconClassName="bg-tab-fertilizer-soft text-tab-fertilizer ring-tab-fertilizer/30"
      />

      {selectedKey === null ? (
        <>
          {listQuery.data ? (
            <Alert variant="info" className="mb-5">
              <p className="text-sm leading-6">
                {t('market.tab.snapshotNote', { date: formatDate(listQuery.data.retrievedAt, i18n.language) })}{' '}
                <span className="font-semibold">{t('market.tab.honestyLine')}</span>
              </p>
            </Alert>
          ) : null}
          {listQuery.isLoading ? (
            <InlineSkeleton lines={4} />
          ) : listQuery.isError ? (
            <Alert variant="danger">
              <p className="text-sm">{t('market.tab.loadError')}</p>
            </Alert>
          ) : (
            <>
              <div className="relative mb-4 max-w-md">
                <Label htmlFor="market-crop-search" className="sr-only">
                  {t('market.tab.searchPlaceholder')}
                </Label>
                <Search
                  className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="market-crop-search"
                  className="ps-9 pe-11"
                  placeholder={t('market.tab.searchPlaceholder')}
                  value={cropSearch}
                  onChange={(event) => setCropSearch(event.target.value)}
                />
                {cropSearch ? (
                  <button
                    type="button"
                    aria-label={t('common.clearSelection')}
                    className="absolute end-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => setCropSearch('')}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant={favouritesOnly ? 'default' : 'outline'}
                  size="sm"
                  aria-pressed={favouritesOnly}
                  onClick={() => setFavouritesOnly((value) => !value)}
                >
                  <Star className="h-4 w-4" aria-hidden="true" />
                  {t('extras.watchlistOnly')}
                </Button>
                <p className="min-w-0 flex-1 text-xs leading-5 text-muted-foreground">
                  {t('extras.watchlistHint')}
                </p>
              </div>
              {visibleCrops.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  {favouritesOnly && !cropSearch
                    ? t('extras.watchlistEmpty')
                    : t('market.tab.searchNoMatch')}
                </p>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {visibleCrops.map((crop) => (
                    <CropCard
                      key={crop.key}
                      crop={crop}
                      onSelect={setSelectedKey}
                      watching={watchedKeys.has(crop.key)}
                      onToggleWatch={handleToggleWatch}
                    />
                  ))}
                </div>
              )}
            </>
          )}
          <ExportChecklistSection />
        </>
      ) : detailQuery.isLoading ? (
        <InlineSkeleton lines={4} />
      ) : detailQuery.isError || !detailQuery.data ? (
        <div>
          <Button type="button" variant="ghost" size="sm" onClick={() => setSelectedKey(null)} className="mb-4 -ms-2">
            <ArrowLeft className="me-1.5 h-4 w-4" aria-hidden="true" />
            {t('market.tab.backToList')}
          </Button>
          <Alert variant="danger">
            <p className="text-sm">{t('market.tab.detailLoadError')}</p>
          </Alert>
        </div>
      ) : (
        <CropDetail detail={detailQuery.data} onBack={() => setSelectedKey(null)} />
      )}
    </div>
  );
}
