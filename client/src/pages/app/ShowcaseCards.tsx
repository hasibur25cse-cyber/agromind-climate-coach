import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BarChart3, CloudRainWind, IdCard, MapPin, Sprout } from 'lucide-react';
import { CollapsibleSection } from '@/components/common/CollapsibleSection';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useImpact } from '@/api/hooks';
import type { Farm, RiskSnapshot, User } from '@/api/types';
import { formatNumber } from '@/lib/utils';

/**
 * Showcase cards requested 2026-12-16 (demo-mode companion features):
 * flood/heavy-rain readiness, farmer card and impact dashboard.
 * All three are collapsed by default (A2 rule) and show only real
 * account/farm data — no invented counts, prices or forecasts.
 */

export function FloodRiskCard({ snapshot, farmId }: { snapshot?: RiskSnapshot; farmId?: string }) {
  const { t, i18n } = useTranslation();
  const heavyRain = snapshot?.risks.find((risk) => risk.riskType === 'heavy_rain');
  const level = heavyRain?.level ?? 'unknown';
  const rainfall = heavyRain?.inputs?.rainfall7dMm;
  const actionKey =
    level === 'high'
      ? 'showcase.flood.actionHigh'
      : level === 'moderate'
        ? 'showcase.flood.actionModerate'
        : level === 'low'
          ? 'showcase.flood.actionLow'
          : 'showcase.flood.unknown';

  return (
    <CollapsibleSection
      title={t('showcase.flood.title')}
      description={t('showcase.flood.subtitle')}
      icon={<CloudRainWind className="h-4 w-4 shrink-0 text-tab-risk" aria-hidden="true" />}
    >
      <div className="space-y-3 text-sm leading-7">
        <Badge variant={level === 'high' ? 'danger' : 'secondary'}>
          {t(`riskLevel.${level}`)}
        </Badge>
        <p>{t(actionKey)}</p>
        {heavyRain?.explanation ? (
          <p className="text-muted-foreground">{heavyRain.explanation}</p>
        ) : null}
        {typeof rainfall === 'number' ? (
          <p className="text-muted-foreground">
            {t('showcase.flood.rainfall', { value: formatNumber(rainfall, i18n.language) })}
          </p>
        ) : null}
        <p className="text-xs leading-6 text-muted-foreground">{t('showcase.flood.sourceNote')}</p>
        {farmId ? (
          <Button asChild variant="outline" size="sm">
            <Link to={`/app/farms/${farmId}?tab=advice`}>{t('showcase.flood.checkAdvice')}</Link>
          </Button>
        ) : null}
      </div>
    </CollapsibleSection>
  );
}

export function FarmerCard({ user, farms }: { user?: User | null; farms: Farm[] }) {
  const { t, i18n } = useTranslation();
  const crops = [...new Set(farms.map((farm) => farm.crop?.name).filter(Boolean))];
  const totalLand = farms.reduce((sum, farm) => sum + (farm.sizeInDecimal ?? 0), 0);
  const year = user?.createdAt ? new Date(user.createdAt).getFullYear() : null;

  return (
    <CollapsibleSection
      title={t('showcase.farmerCard.title')}
      description={t('showcase.farmerCard.subtitle')}
      icon={<IdCard className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />}
    >
      <div className="space-y-3 text-sm leading-7">
        <p className="text-base font-semibold">{user?.name}</p>
        <p className="flex items-center gap-1.5 text-muted-foreground">
          <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
          {user?.district ?? farms[0]?.district ?? t('showcase.farmerCard.noDistrict')}
          {year
            ? ` · ${t('showcase.farmerCard.memberSince', {
                year: formatNumber(year, i18n.language, { useGrouping: false }),
              })}`
            : ''}
        </p>
        <dl className="grid grid-cols-3 gap-3 text-center">
          <div className="rounded-xl border border-border/70 p-3">
            <dt className="text-xs text-muted-foreground">{t('showcase.farmerCard.farms')}</dt>
            <dd className="text-lg font-bold">{formatNumber(farms.length, i18n.language)}</dd>
          </div>
          <div className="rounded-xl border border-border/70 p-3">
            <dt className="text-xs text-muted-foreground">{t('showcase.farmerCard.land')}</dt>
            <dd className="text-lg font-bold">
              {totalLand > 0
                ? `${formatNumber(totalLand, i18n.language, { maximumFractionDigits: 2 })} ${t('showcase.farmerCard.decimal')}`
                : '—'}
            </dd>
          </div>
          <div className="rounded-xl border border-border/70 p-3">
            <dt className="text-xs text-muted-foreground">{t('showcase.farmerCard.crops')}</dt>
            <dd className="text-lg font-bold">{formatNumber(crops.length, i18n.language)}</dd>
          </div>
        </dl>
        {crops.length > 0 ? (
          <p className="flex flex-wrap items-center gap-1.5">
            <Sprout className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {crops.map((crop) => (
              <Badge key={crop} variant="outline">
                {crop}
              </Badge>
            ))}
          </p>
        ) : null}
        {farms[0] ? (
          <Button asChild variant="outline" size="sm">
            <Link to={`/app/farms/${farms[0].id}`}>{t('showcase.farmerCard.viewFarm')}</Link>
          </Button>
        ) : null}
      </div>
    </CollapsibleSection>
  );
}

export function ImpactDashboardCard({ farmId }: { farmId?: string }) {
  const { t, i18n } = useTranslation();
  const impactQuery = useImpact(farmId);
  const data = impactQuery.data;
  const isEmpty =
    data !== undefined &&
    data.totalAlertsSent === 0 &&
    data.adviceGivenCount === 0 &&
    data.feedbackRecordedCount === 0;

  return (
    <CollapsibleSection
      title={t('showcase.impactDash.title')}
      description={t('showcase.impactDash.subtitle')}
      icon={<BarChart3 className="h-4 w-4 shrink-0 text-tab-impact" aria-hidden="true" />}
    >
      <div className="space-y-3 text-sm leading-7">
        {impactQuery.isPending ? (
          <p className="text-muted-foreground">{t('showcase.impactDash.loading')}</p>
        ) : impactQuery.error ? (
          <p className="text-muted-foreground">{t('showcase.impactDash.error')}</p>
        ) : isEmpty ? (
          <p className="text-muted-foreground">{t('showcase.impactDash.empty')}</p>
        ) : data ? (
          <>
            <dl className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl border border-border/70 p-3">
                <dt className="text-xs text-muted-foreground">{t('showcase.impactDash.alerts')}</dt>
                <dd className="text-lg font-bold">{formatNumber(data.totalAlertsSent, i18n.language)}</dd>
              </div>
              <div className="rounded-xl border border-border/70 p-3">
                <dt className="text-xs text-muted-foreground">{t('showcase.impactDash.advice')}</dt>
                <dd className="text-lg font-bold">{formatNumber(data.adviceGivenCount, i18n.language)}</dd>
              </div>
              <div className="rounded-xl border border-border/70 p-3">
                <dt className="text-xs text-muted-foreground">{t('showcase.impactDash.feedback')}</dt>
                <dd className="text-lg font-bold">{formatNumber(data.feedbackRecordedCount, i18n.language)}</dd>
              </div>
            </dl>
            <p className="text-muted-foreground">
              {t('showcase.impactDash.followed')}: {formatNumber(data.actionsFollowedSummary.yes, i18n.language)} ·{' '}
              {t('impact.followedPartly')}: {formatNumber(data.actionsFollowedSummary.partly, i18n.language)} ·{' '}
              {t('impact.followedNo')}: {formatNumber(data.actionsFollowedSummary.no, i18n.language)}
            </p>
          </>
        ) : null}
        {farmId ? (
          <Button asChild variant="outline" size="sm">
            <Link to={`/app/farms/${farmId}?tab=impact`}>
              {t('showcase.impactDash.viewDetails')}
            </Link>
          </Button>
        ) : null}
      </div>
    </CollapsibleSection>
  );
}
