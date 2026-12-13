import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Sprout, Store } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useMarketCrops } from '@/api/hooks';
import type { MarketCropSummary } from '@/api/types';
import { cn, formatDate, formatNumber } from '@/lib/utils';

/**
 * Dashboard "আজকের বাজার" (Today's Market) headline-price card.
 *
 * Honesty rules (same as the market tab):
 * - prices are dated official-board figures (DAM/TCB snapshot), never
 *   live — every row shows the board date it came from;
 * - only crops that actually have a verified board price are shown;
 * - no "top movers" — real price history does not exist yet;
 * - any load failure hides the card silently so the dashboard never
 *   breaks because market data did.
 */

const HEADLINE_KEYS = ['rice', 'potato', 'onion', 'lentil', 'chilli'];
const MAX_ROWS = 5;

function unitLabel(unit: string, language: string): string {
  if (unit === 'litre') return language === 'en' ? 'litre' : 'লিটার';
  if (unit === 'kg') return language === 'en' ? 'kg' : 'কেজি';
  return unit;
}

function pickHeadlineCrops(crops: MarketCropSummary[]): MarketCropSummary[] {
  const priced = crops.filter((crop) => crop.latestPrice !== null);
  const byKey = new Map(priced.map((crop) => [crop.key, crop]));
  const headline = HEADLINE_KEYS.map((key) => byKey.get(key)).filter(
    (crop): crop is MarketCropSummary => Boolean(crop),
  );
  const rest = priced.filter((crop) => !HEADLINE_KEYS.includes(crop.key));
  return [...headline, ...rest].slice(0, MAX_ROWS);
}

function MarketRow({ crop, language }: { crop: MarketCropSummary; language: string }) {
  const { t } = useTranslation();
  const price = crop.latestPrice!;
  const name = language === 'en' ? crop.nameEn : crop.nameBn;
  const item = language === 'en' ? price.item : price.itemBn;
  return (
    <li>
      <Link
        to="/app/market"
        className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={`${name} — ${t('dashboard.market.viewAll')}`}
      >
        {crop.imageSlug ? (
          <img
            src={`/images/crops/${crop.imageSlug}.jpg`}
            alt={name}
            loading="lazy"
            className="h-12 w-12 shrink-0 rounded-xl object-cover"
          />
        ) : (
          <span
            className="icon-tile h-12 w-12 shrink-0 bg-primary-soft text-primary ring-1 ring-primary/15"
            aria-hidden="true"
          >
            <Sprout className="h-5 w-5" aria-hidden="true" />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{name}</span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
            {item} · {t('market.tab.priceAsOf')}: {formatDate(price.priceDate, language)}
          </span>
        </span>
        <span className="shrink-0 space-y-0.5 text-end">
          {(['retail', 'wholesale'] as const).map((level) => {
            const levelPrice = level === 'retail' ? crop.retailPrice : crop.wholesalePrice;
            return (
              <span key={level} className="block text-sm font-bold">
                <span className="me-1.5 text-xs font-medium text-muted-foreground">
                  {t(`market.tab.${level}`)}
                </span>
                {levelPrice ? (
                  <>
                    ৳{formatNumber(levelPrice.low, language)}–{formatNumber(levelPrice.high, language)}
                    <span className="ms-1 text-xs font-medium text-muted-foreground">
                      / {unitLabel(levelPrice.unit, language)}
                    </span>
                  </>
                ) : (
                  <span className="text-xs font-semibold text-muted-foreground">
                    {t('market.tab.priceUnavailable')}
                  </span>
                )}
              </span>
            );
          })}
        </span>
      </Link>
    </li>
  );
}

export function DashboardMarketCard({ className }: { className?: string }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const query = useMarketCrops();

  if (query.isPending) {
    return (
      <Card className={className} aria-busy="true">
        <CardHeader>
          <CardTitle>{t('dashboard.market.title')}</CardTitle>
          <CardDescription>{t('dashboard.market.subtitle')}</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="sr-only">{t('dashboard.market.loading')}</p>
          <div className="space-y-2" aria-hidden="true">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="h-14 animate-pulse rounded-xl bg-muted" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  // Silent hide on any failure — the dashboard must never break over this card.
  if (query.error || !query.data) return null;

  const rows = pickHeadlineCrops(query.data.crops);
  if (rows.length === 0) return null;

  return (
    <Card className={cn(className)}>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="icon-tile h-10 w-10 shrink-0 bg-primary-soft text-primary ring-1 ring-primary/15">
            <Store className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <CardTitle>{t('dashboard.market.title')}</CardTitle>
            <CardDescription>{t('dashboard.market.subtitle')}</CardDescription>
          </div>
        </div>
        <Button asChild variant="ghost" size="sm" className="shrink-0">
          <Link to="/app/market">
            {t('dashboard.market.viewAll')}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-border/60">
          {rows.map((crop) => (
            <MarketRow key={crop.key} crop={crop} language={language} />
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
