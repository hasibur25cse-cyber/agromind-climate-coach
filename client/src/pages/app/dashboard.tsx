import { useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  CloudSun,
  FlaskConical,
  MapPin,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Settings2,
  Sparkles,
  Sprout,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert } from '@/components/ui/alert';
import { PageHeader, EmptyState, ErrorState, PageSkeleton, DataQualityBanner, SectionHeading } from '@/components/common/States';
import { RiskCards } from '@/components/domain/RiskCards';
import { SourceLinkBadge } from '@/components/common/SourceCitation';
import { ConfidenceBadge } from '@/components/common/RiskBadge';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { usePageTitle } from '@/hooks/usePageTitle';
import { useAdvice, useFarms, useRefreshRisk, useRisk } from '@/api/hooks';
import { daysSince, formatDate, formatDateTime, relativeTime } from '@/lib/utils';
import { getApiErrorMessage } from '@/lib/errors';
import { MyCropsSection, TodayActivitiesSection } from './MyCropsSections';
import { DashboardMarketCard } from './DashboardMarketCard';
import { FarmerCard, FloodRiskCard, ImpactDashboardCard } from './ShowcaseCards';
import { DashboardForecastCard } from './DashboardForecastCard';
import { OnboardingChecklist } from './OnboardingChecklist';
import { SaveButton } from '@/components/domain/SaveButton';
import { cn } from '@/lib/utils';

function BmdWarningBanner() {
  const { t } = useTranslation();
  const warning = t('dashboard.bmdWarning');
  if (!warning) return null;
  return <Alert variant="warning">{warning}</Alert>;
}
function QuickActions({ farmId }: { farmId?: string }) {
  const { t } = useTranslation();
  const cards = [
    { icon: ClipboardList, tone: 'border-tab-advice/25 bg-tab-advice-soft/40', tile: 'bg-tab-advice-soft text-tab-advice ring-tab-advice/15', label: t('dashboard.quick.actions'), to: farmId ? `/app/farms/${farmId}?tab=advice` : '/app/farms/new' },
    { icon: CloudSun, tone: 'border-tab-risk/25 bg-tab-risk-soft/40', tile: 'bg-tab-risk-soft text-tab-risk ring-tab-risk/15', label: t('dashboard.quick.weather'), to: farmId ? `/app/farms/${farmId}?tab=risk` : '/app/farms/new' },
    { icon: RotateCcw, tone: 'border-tab-rotation/25 bg-tab-rotation-soft/40', tile: 'bg-tab-rotation-soft text-tab-rotation ring-tab-rotation/15', label: t('dashboard.quick.rotation'), to: farmId ? `/app/farms/${farmId}?tab=rotation` : '/app/farms/new' },
    { icon: FlaskConical, tone: 'border-tab-fertilizer/25 bg-tab-fertilizer-soft/40', tile: 'bg-tab-fertilizer-soft text-tab-fertilizer ring-tab-fertilizer/15', label: t('dashboard.quick.fertilizer'), to: farmId ? `/app/farms/${farmId}?tab=fertilizer` : '/app/farms/new' },
  ];
  return (
    <section aria-label={t('dashboard.quick.label')}>
      <h2 className="sr-only">{t('dashboard.quick.label')}</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <Link
            key={card.label}
            to={card.to}
            className={cn('flex min-h-[5.5rem] items-center gap-3 rounded-2xl border p-4 shadow-xs transition hover:shadow-md', card.tone)}
          >
            <span className={cn('icon-tile h-11 w-11', card.tile)}>
              <card.icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="text-lg font-bold">{card.label}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
export default function DashboardPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  usePageTitle(t('dashboard.title'));

  const farmsQuery = useFarms(1, 50);
  const farms = farmsQuery.data?.data ?? [];

  const selectedId = searchParams.get('farm');
  const selectedFarm = useMemo(
    () => farms.find((farm) => farm.id === selectedId) ?? farms[0],
    [farms, selectedId],
  );

  useEffect(() => {
    if (selectedFarm && selectedId !== selectedFarm.id) {
      setSearchParams({ farm: selectedFarm.id }, { replace: true });
    }
  }, [selectedFarm, selectedId, setSearchParams]);

  const riskQuery = useRisk(selectedFarm?.id, { enabled: Boolean(selectedFarm?.id) });
  const adviceQuery = useAdvice(selectedFarm?.id);
  const refreshRisk = useRefreshRisk(selectedFarm?.id ?? '');

  const latestAdvice = adviceQuery.data?.[0];
  const adviceActions = latestAdvice?.actions ?? [];
  const riskAge = daysSince(riskQuery.data?.computedAt);

  const qualityState: 'good' | 'stale' | 'missing' | 'pending' =
    riskQuery.isPending || riskQuery.isLoading
      ? 'pending'
      : riskQuery.error
        ? 'pending'
        : !riskQuery.data?.computedAt
          ? 'missing'
          : riskAge !== null && riskAge > 2
            ? 'stale'
            : 'good';

  const handleRefresh = async () => {
    if (!selectedFarm) return;
    try {
      await refreshRisk.mutateAsync();
      toast({ description: t('toast.riskRefreshed'), variant: 'success' });
    } catch (error) {
      toast({ description: getApiErrorMessage(error, t), variant: 'warning' });
    }
  };

  if (farmsQuery.isPending) {
    return <PageSkeleton />;
  }

  if (farmsQuery.error) {
    return (
      <>
        <PageHeader title={t('dashboard.title')} description={t('dashboard.subtitle')} />
        <ErrorState error={farmsQuery.error} onRetry={() => farmsQuery.refetch()} />
      </>
    );
  }

  if (farms.length === 0) {
    return (
      <>
        <QuickActions />
        <PageHeader
          title={t('dashboard.title')}
          description={t('dashboard.subtitle')}
          eyebrow={user ? `${t('dashboard.greeting')}, ${user.name}` : undefined}
        />
        <OnboardingChecklist userId={user?.id} farms={farms} hasAdvice={false} />
        <BmdWarningBanner />
        <EmptyState
          icon={Sprout}
          title={t('dashboard.noFarmTitle')}
          description={t('dashboard.noFarmBody')}
          action={
            <Button asChild size="lg">
              <Link to="/app/farms/new">
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                {t('dashboard.addFarm')}
              </Link>
            </Button>
          }
        />
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {[
            { icon: MapPin, titleKey: 'landing.steps.oneTitle', bodyKey: 'landing.steps.oneBody', tileClassName: 'bg-tab-backtest-soft text-tab-backtest ring-tab-backtest/15' },
            { icon: ClipboardList, titleKey: 'landing.steps.twoTitle', bodyKey: 'landing.steps.twoBody', tileClassName: 'bg-primary-soft text-primary ring-primary/15' },
            { icon: ClipboardCheck, titleKey: 'landing.steps.threeTitle', bodyKey: 'landing.steps.threeBody', tileClassName: 'bg-tab-impact-soft text-tab-impact ring-tab-impact/15' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Card key={item.titleKey} variant="sand" className="border-dashed p-5">
                <span className={`icon-tile h-9 w-9 ring-1 ${item.tileClassName}`}>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <h3 className="mt-3 text-sm">{t(item.titleKey)}</h3>
                <p className="mt-1.5 text-xs leading-6 text-muted-foreground">{t(item.bodyKey)}</p>
              </Card>
            );
          })}
        </div>
        <DashboardForecastCard
          className="mt-6"
          initialDistrict={user?.district ?? 'Dhaka'}
        />
        <DashboardMarketCard className="mt-6" />
      </>
    );
  }

  return (
    <>
      <QuickActions farmId={selectedFarm?.id} />
      <PageHeader
        eyebrow={user ? `${t('dashboard.greeting')}, ${user.name}` : undefined}
        title={t('dashboard.title')}
        description={t('dashboard.subtitle')}
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link to="/app/farms/new">
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                {t('nav.newFarm')}
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link to={`/app/farms/${selectedFarm!.id}`}>
                {t('dashboard.viewFarm')}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </>
        }
      />
      <OnboardingChecklist
        userId={user?.id}
        farms={farms}
        hasAdvice={Boolean(latestAdvice)}
      />
      <BmdWarningBanner />
      <DashboardForecastCard
        className="mt-6"
        initialDistrict={selectedFarm?.district ?? user?.district ?? 'Dhaka'}
      />
      <DashboardMarketCard className="mt-6" />
      <TodayActivitiesSection farms={farms} />
      <MyCropsSection farms={farms} />
      <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-border/80 bg-gradient-to-br from-card via-card to-sand/40 p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className="icon-tile h-11 w-11 bg-primary-soft text-primary ring-1 ring-primary/15">
            <Sprout className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <label htmlFor="farm-switcher" className="block text-2xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              {t('dashboard.farmSwitcher')}
            </label>
            <SearchableSelect
              id="farm-switcher"
              value={selectedFarm?.id ?? ''}
              allowClear={false}
              onChange={(farmId) => setSearchParams({ farm: farmId })}
              options={farms.map((farm) => ({
                value: farm.id,
                label: `${farm.name} — ${farm.upazila}, ${farm.district}`,
                searchText: `${farm.name} ${farm.upazila} ${farm.district}`,
              }))}
              className="mt-0.5 min-w-0"
              inputClassName="text-base font-semibold"
            />
      </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="outline" className="gap-1.5">
            <MapPin className="h-3 w-3" aria-hidden="true" />
            {selectedFarm?.upazila}, {selectedFarm?.district}
          </Badge>
          <Badge variant="secondary" className="gap-1.5">
            <CalendarDays className="h-3 w-3" aria-hidden="true" />
            {formatDate(new Date(), i18n.language, { day: 'numeric', month: 'long', weekday: 'long' })}
          </Badge>
          <Link
            to="/app/settings"
            className="hidden items-center gap-1 rounded-lg px-2 py-1 font-semibold text-muted-foreground hover:bg-muted hover:text-foreground sm:inline-flex"
          >
            <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
            {t('common.settings')}
          </Link>
        </div>
      </div>

      <DataQualityBanner
        state={qualityState}
        days={riskAge}
        onRefresh={handleRefresh}
        refreshing={refreshRisk.isPending}
      />

      <section aria-labelledby="today-risk">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="today-risk" className="text-2xl">{t('dashboard.riskTitle')}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t('dashboard.riskSubtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {riskQuery.data?.computedAt ? (
              <span className="text-xs text-muted-foreground">
                {t('dashboard.lastUpdated')}: {formatDateTime(riskQuery.data.computedAt, i18n.language)}
              </span>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              loading={refreshRisk.isPending}
              loadingLabel={t('risk.refreshing')}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t('dashboard.refreshRisk')}
            </Button>
          </div>
        </div>
        <RiskCards
          snapshot={riskQuery.data}
          isLoading={riskQuery.isPending && Boolean(selectedFarm)}
          error={riskQuery.error}
        />
      </section>

      <div className="mt-6 grid items-start gap-4 lg:grid-cols-3">
        <FloodRiskCard snapshot={riskQuery.data} farmId={selectedFarm?.id} />
        <FarmerCard user={user} farms={farms} />
        <ImpactDashboardCard farmId={selectedFarm?.id} />
      </div>

      <div className="mt-8 grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div>
              <CardTitle>{t('dashboard.actionsTitle')}</CardTitle>
              <CardDescription>{t('advice.subtitle')}</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm" className="shrink-0">
              <Link to={`/app/farms/${selectedFarm!.id}?tab=advice`}>
                {t('dashboard.viewAdvice')}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {adviceQuery.isPending ? (
              <div className="space-y-3" role="status" aria-busy="true">
                <span className="sr-only">{t('common.loading')}</span>
                {[0, 1, 2].map((index) => (
                  <div key={index} className="h-16 animate-pulse rounded-lg bg-muted" aria-hidden="true" />
                ))}
              </div>
            ) : adviceActions.length > 0 ? (
              <ol className="space-y-3">
                {adviceActions.map((action, index) => (
                  <li key={`${action.sourceChunk}-${index}`} className="flex items-start gap-3 rounded-xl border border-border/70 bg-background/55 p-4 transition-colors hover:border-primary/20 hover:bg-card">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gradient-to-b from-primary to-primary/90 text-2xs font-bold text-primary-foreground shadow-xs">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm leading-7">{action.text}</p>
                      <div className="mt-2">
                        <SourceLinkBadge url={action.sourceUrl} />
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <EmptyState
                icon={Sparkles}
                title={t('dashboard.actionsEmptyTitle')}
                description={
                  adviceQuery.error ? getApiErrorMessage(adviceQuery.error, t) : t('dashboard.actionsEmptyBody')
                }
                action={
                  <Button asChild variant="outline" size="sm">
                    <Link to={`/app/farms/${selectedFarm!.id}?tab=advice`}>{t('advice.title')}</Link>
                  </Button>
                }
                className="border-0 bg-none py-6 shadow-none"
              />
            )}
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>{t('dashboard.lastAdviceTitle')}</CardTitle>
            </CardHeader>
            <CardContent>
              {latestAdvice ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <ConfidenceBadge level={latestAdvice.confidence} />
                    <Badge variant="outline">{formatDateTime(latestAdvice.createdAt, i18n.language)}</Badge>
                  </div>
                  <p className="line-clamp-4 text-sm leading-7 text-muted-foreground">
                    {latestAdvice.actions[0]?.text ?? t('advice.emptyBody')}
                  </p>
                  <p className="text-2xs text-muted-foreground">
                    {relativeTime(latestAdvice.createdAt, i18n.language, t)}
                  </p>
                  <div className="flex items-center gap-2">
                    <Button asChild variant="outline" size="sm" className="flex-1">
                      <Link to={`/app/farms/${selectedFarm!.id}?tab=advice`}>{t('common.viewDetails')}</Link>
                    </Button>
                    <SaveButton kind="advice" refId={latestAdvice.id} />
                  </div>
                </div>
              ) : (
                <div className="text-center">
                  <ClipboardCheck className="mx-auto h-8 w-8 text-muted-foreground/60" aria-hidden="true" />
                  <p className="mt-2 text-sm text-muted-foreground">{t('dashboard.lastAdviceEmpty')}</p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card variant="sand" className="border-primary/20 shadow-sm">
            <CardContent className="p-5">
              <div className="flex items-start gap-3">
                <span className="icon-tile h-9 w-9 bg-tab-impact-soft text-tab-impact ring-1 ring-tab-impact/15">
                  <Sprout className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold">{selectedFarm?.crop.name}</h3>
                  <p className="mt-1 text-xs leading-6 text-muted-foreground">
                    {selectedFarm?.crop.stage
                      ? t(`cropStage.${selectedFarm.crop.stage}`)
                      : t('common.notAvailable')}
                    {selectedFarm?.crop.plantingDate
                      ? ` · ${t('common.plantingDate')}: ${formatDate(selectedFarm.crop.plantingDate, i18n.language)}`
                      : ''}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {riskQuery.error ? (
        <Alert variant="info" className={cn('mt-6')} title={t('dashboard.dataQualityTitle')}>
          {t('dashboard.dataQualityPending')}
        </Alert>
      ) : null}

      <div className="mt-8">
        <SectionHeading
          title={t('landing.steps.title')}
          description={t('landing.steps.subtitle')}
        />
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {[
            { icon: MapPin, titleKey: 'landing.steps.oneTitle' },
            { icon: ClipboardList, titleKey: 'landing.steps.twoTitle' },
            { icon: ClipboardCheck, titleKey: 'landing.steps.threeTitle' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.titleKey} className="flex items-center gap-3 rounded-xl border border-border/80 bg-card/80 p-4 shadow-xs">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-primary-soft text-primary ring-1 ring-primary/10">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <p className="text-sm font-semibold">{t(item.titleKey)}</p>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
