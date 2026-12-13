import { useTranslation } from 'react-i18next';
import { ChevronDown, Database, HelpCircle, Clock3, Wind } from 'lucide-react';
import type { RiskItem, RiskSnapshot, RiskType } from '@/api/types';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ActivationState } from '@/components/common/States';
import { ConfidenceBadge, RiskBadge, RiskTypeIcon } from '@/components/common/RiskBadge';
import { SourceCitation } from '@/components/common/SourceCitation';
import { formatNumber, relativeTime } from '@/lib/utils';
import { cn } from '@/lib/utils';
import { RiskPhoto } from './ItemPhotos';

/**
 * Every risk type always renders a card (fix 2026-12-13: heat looked
 * "missing" because outside rice-flowering it is honestly `unknown`
 * with a null score). Missing snapshot data renders the honest
 * unavailable card; an unknown level still shows the real observed
 * temperature so the card is never an empty shell.
 */
export const EXPECTED_RISK_TYPES: RiskType[] = ['heat', 'heavy_rain', 'drought', 'cold_wave'];
const expectedTypes = EXPECTED_RISK_TYPES;

function RiskSkeleton() {
  return (
    <Card className="space-y-4 p-5" aria-hidden="true">
      <div className="flex items-center justify-between">
        <Skeleton className="h-10 w-10 rounded-lg" />
        <Skeleton className="h-6 w-16 rounded-full" />
      </div>
      <Skeleton className="h-5 w-1/2" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-8 w-full rounded-lg" />
    </Card>
  );
}

function InactiveRiskCard({ type }: { type: RiskType }) {
  const { t } = useTranslation();
  return (
    <Card className="flex h-full flex-col overflow-hidden border-dashed border-border/80 bg-muted/15 p-5">
      <RiskPhoto type={type} alt={t(`riskType.${type}`)} className="-mx-5 -mt-5 mb-4 h-24" />
      <div className="flex items-start justify-between gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-muted text-muted-foreground ring-1 ring-border/60">
          <RiskTypeIcon type={type} className="h-5 w-5" />
        </span>
        <RiskBadge level="unknown" />
      </div>
      <h3 className="mt-3.5 text-base">{t(`riskType.${type}`)}</h3>
      <p className="mt-1.5 flex-1 text-sm leading-7 text-muted-foreground">{t('dashboard.riskUnavailableBody')}</p>
      <div className="mt-4 flex items-center justify-between border-t border-border/60 pt-3 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Database className="h-3.5 w-3.5" aria-hidden="true" />
          {t('common.source')}: —
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
          —
        </span>
      </div>
    </Card>
  );
}

function RiskCard({ risk, computedAt }: { risk?: RiskItem; computedAt?: string }) {
  const { t, i18n } = useTranslation();

  if (!risk) return null;

  const level = risk.level;
  const inputs = risk.inputs ?? {};
  const temperatureMax =
    typeof inputs.tmax === 'number'
      ? inputs.tmax
      : typeof inputs.temperatureMax === 'number'
        ? inputs.temperatureMax
        : null;
  const rainfall7dMm = typeof inputs.rainfall7dMm === 'number' ? inputs.rainfall7dMm : null;
  const consecutiveDryDays =
    typeof inputs.consecutiveDryDays === 'number' ? inputs.consecutiveDryDays : null;

  return (
    <Card className="premium-card-hover flex h-full flex-col overflow-hidden p-5">
      <RiskPhoto type={risk.riskType} alt={t(`riskType.${risk.riskType}`)} className="-mx-5 -mt-5 mb-4 h-24" />
      <div className="flex items-start justify-between gap-3">
        <span
          className={cn(
            'icon-tile h-10 w-10 ring-1 ring-black/5 dark:ring-white/10',
            level === 'high'
              ? 'bg-risk-high-soft text-risk-high'
              : level === 'moderate'
                ? 'bg-risk-moderate-soft text-risk-moderate'
                : level === 'low'
                  ? 'bg-risk-low-soft text-risk-low'
                  : 'bg-risk-unknown-soft text-risk-unknown',
          )}
        >
          <RiskTypeIcon type={risk.riskType} className="h-5 w-5" />
        </span>
        <RiskBadge level={level} />
      </div>
      <div className="mt-4 flex items-baseline justify-between gap-2">
        <h3 className="text-base">{t(`riskType.${risk.riskType}`)}</h3>
        <span className="rounded-lg bg-muted/70 px-2 py-1 text-lg font-bold leading-none tabular-nums text-foreground">
          {formatNumber(risk.score, i18n.language)}
        </span>
      </div>
      <p className="mt-2 flex-1 text-sm leading-7 text-muted-foreground">{risk.explanation}</p>
      {level === 'unknown' && temperatureMax !== null ? (
        <p className="mt-2 rounded-lg bg-muted/50 px-3 py-2 text-xs leading-6 text-muted-foreground">
          {t('risk.unknownObserved', {
            value: formatNumber(temperatureMax, i18n.language, { maximumFractionDigits: 1 }),
          })}
        </p>
      ) : null}

      <details className="group mt-3 rounded-xl border border-border/70 bg-muted/25 transition-colors open:bg-muted/35">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-xs font-semibold">
          {t('dashboard.why')}
          <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="space-y-3 border-t border-border/60 p-3">
          <dl className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <dt className="text-muted-foreground">{t('risk.maxTemp')}</dt>
              <dd className="font-semibold tabular-nums">
                {temperatureMax !== null
                  ? `${formatNumber(temperatureMax, i18n.language, { maximumFractionDigits: 1 })} ${t('units.celsius')}`
                  : t('common.notAvailable')}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t('risk.rain7d')}</dt>
              <dd className="font-semibold tabular-nums">
                {rainfall7dMm !== null
                  ? `${formatNumber(rainfall7dMm, i18n.language, { maximumFractionDigits: 1 })} ${t('units.mm')}`
                  : t('common.notAvailable')}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t('risk.dryDays')}</dt>
              <dd className="font-semibold tabular-nums">
                {consecutiveDryDays !== null
                  ? `${formatNumber(consecutiveDryDays, i18n.language)} ${t('units.days')}`
                  : t('common.notAvailable')}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t('risk.ruleVersion')}</dt>
              <dd className="font-semibold">{risk.ruleVersion ?? '—'}</dd>
            </div>
          </dl>
          {risk.level === 'unknown' && inputs.reason ? (
            <p className="text-xs leading-6 text-muted-foreground">{String(inputs.reason)}</p>
          ) : null}
          <SourceCitation sources={risk.dataSources ?? []} />
        </div>
      </details>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
        <ConfidenceBadge level={risk.confidence ?? 'low'} />
        <span className="text-2xs text-muted-foreground">
          {computedAt ? relativeTime(computedAt, i18n.language, t) : '—'}
        </span>
      </div>
    </Card>
  );
}

export function RiskCards({
  snapshot,
  isLoading,
  error,
}: {
  snapshot?: RiskSnapshot;
  isLoading?: boolean;
  error?: unknown;
}) {
  const { t } = useTranslation();
  const risks = snapshot?.risks ?? [];
  const hasData = risks.length > 0;
  const pending = Boolean(error) && !hasData;

  return (
    <div>
      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {expectedTypes.map((type) => (
            <RiskSkeleton key={type} />
          ))}
        </div>
      ) : null}

      {!isLoading && pending ? (
        <ActivationState
          compact
          title={t('risk.activationTitle')}
          description={t('risk.activationBody')}
          className="mb-4"
        />
      ) : null}

      {!isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {hasData
            ? expectedTypes.map((type) => {
                const risk = risks.find((item) => item.riskType === type);
                return risk ? (
                  <RiskCard key={type} risk={risk} computedAt={snapshot?.computedAt ?? undefined} />
                ) : (
                  <InactiveRiskCard key={type} type={type} />
                );
              })
            : expectedTypes.map((type) => <InactiveRiskCard key={type} type={type} />)}
        </div>
      ) : null}

      {!isLoading ? (
        <p className="mt-4 flex items-start gap-2 rounded-xl border border-dashed border-border/80 bg-card/40 px-3 py-2.5 text-xs leading-6 text-muted-foreground">
          <Wind className="mt-1 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t('risk.windNote')}</span>
        </p>
      ) : null}
    </div>
  );
}

export function RiskLoadingNote() {
  const { t } = useTranslation();
  return (
    <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
      {t('dashboard.riskUnavailableBody')}
    </p>
  );
}
