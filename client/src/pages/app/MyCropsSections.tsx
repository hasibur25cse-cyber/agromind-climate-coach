import { Link } from 'react-router-dom';
import { CropStageBadge } from '@/components/domain/CropStageBadge';
import { useTranslation } from 'react-i18next';
import { ArrowRight, CalendarClock, ClipboardList, Sprout } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { Farm } from '@/api/types';
import {
  collectCrops,
  nextUpcomingActivity,
  todayActivities,
  type TodayActivity,
  CROP_CARD_TONES,
  CROP_TILE_TONES,
} from '@/lib/crops';
import { daysUntil, formatDate, formatNumber } from '@/lib/utils';
import { cn } from '@/lib/utils';

/** "আর ২ দিন" / "আজই" / overdue — always computed from the stored date. */
export function countdownText(
  t: (key: string, options?: Record<string, unknown>) => string,
  days: number | null,
  language = 'bn',
): string | null {
  if (days === null) return null;
  if (days < 0) return t('myCrops.overdueBy', { value: formatNumber(-days, language) });
  if (days === 0) return t('myCrops.dueToday');
  return t('myCrops.inDays', { value: formatNumber(days, language) });
}

function cropHref(farm: Farm, cropId: string | null): string {
  return cropId ? `/app/farms/${farm.id}/crops/${cropId}` : `/app/farms/${farm.id}`;
}

/**
 * Package H: "Today's Farming Activities". Tasks are derived from real
 * stored crop data (saved next task, saved expected-harvest date, or the
 * recorded crop stage) — see todayActivities in lib/crops. When nothing
 * is due today the next upcoming dated task is shown with an honest
 * explanation instead of a bare empty message.
 */
export function TodayActivitiesSection({ farms }: { farms: Farm[] }) {
  const { t, i18n } = useTranslation();
  const activities = todayActivities(farms);
  const upcoming = activities.some((activity) => activity.kind !== 'stage-check')
    ? null
    : nextUpcomingActivity(farms);

  const activityTitle = (activity: TodayActivity): string => {
    const name = activity.display.entry.name;
    if (activity.kind === 'planned') {
      return `${name} · ${t(`cropTask.${activity.display.entry.nextTask!.type}`)}`;
    }
    if (activity.kind === 'harvest') return `${name} · ${t('todayActivities.harvestTask')}`;
    const stage = activity.display.entry.stage;
    return `${name} · ${t('todayActivities.stageCheck', {
      stage: stage ? t(`cropStage.${stage}`) : '',
    })}`;
  };

  const activityRow = (activity: TodayActivity) => {
    const { farm, display, days, kind } = activity;
    const overdue = days < 0;
    const future = days > 0;
    return (
      <li key={`${farm.id}-${display.id ?? display.entry.name}-${kind}`}>
        <Link
          to={cropHref(farm, display.id)}
          className={cn(
            'flex items-center gap-3 rounded-2xl border p-3.5 shadow-xs transition hover:shadow-md',
            overdue
              ? 'border-danger/30 bg-danger-soft/40'
              : future
                ? 'border-border bg-card/60'
                : 'border-warning/30 bg-warning-soft/40',
          )}
        >
          <span
            className={cn(
              'icon-tile h-10 w-10 shrink-0',
              overdue
                ? 'bg-danger-soft text-danger ring-danger/15'
                : 'bg-warning-soft text-warning ring-warning/15',
            )}
          >
            <CalendarClock className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold">{activityTitle(activity)}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {farm.name} —{' '}
              {overdue
                ? t('myCrops.overdueBy', { value: formatNumber(-days, i18n.language) })
                : future
                  ? `${t('myCrops.inDays', { value: formatNumber(days, i18n.language) })}${activity.date ? ` · ${formatDate(activity.date, i18n.language)}` : ''}`
                  : kind === 'stage-check'
                    ? t('todayActivities.stageCheckNote')
                    : t('myCrops.dueToday')}
            </span>
          </span>
          <Badge variant={overdue ? 'danger' : future ? 'secondary' : 'warning'}>
            {overdue
              ? t('todayActivities.overdue')
              : future
                ? t('todayActivities.upcoming')
                : t('todayActivities.today')}
          </Badge>
          <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Link>
      </li>
    );
  };

  return (
    <section aria-labelledby="today-activities" className="mt-6">
      <div className="mb-3 flex items-center gap-2">
        <span className="icon-tile h-9 w-9 bg-tab-advice-soft text-tab-advice ring-1 ring-tab-advice/15">
          <ClipboardList className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <h2 id="today-activities" className="text-xl">
            {t('todayActivities.title')}
          </h2>
          <p className="text-sm text-muted-foreground">{t('todayActivities.subtitle')}</p>
        </div>
      </div>
      {activities.length === 0 && !upcoming ? (
        <p className="rounded-2xl border border-dashed border-border bg-card/60 px-4 py-3 text-sm text-muted-foreground">
          {t('todayActivities.emptyExplain')}
        </p>
      ) : (
        <>
          {activities.length > 0 ? (
            <ul className="space-y-2">{activities.map(activityRow)}</ul>
          ) : null}
          {upcoming ? (
            <div className={activities.length > 0 ? 'mt-3' : undefined}>
              <p className="mb-2 text-sm text-muted-foreground">
                {t('todayActivities.noneTodayNext')}
              </p>
              <ul className="space-y-2">{activityRow(upcoming)}</ul>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

/** Package F: My Crops — one card per active crop across all farms. */
export function MyCropsSection({ farms }: { farms: Farm[] }) {
  const { t, i18n } = useTranslation();
  const crops = collectCrops(farms);

  return (
    <section aria-labelledby="my-crops" className="mt-8">
      <div className="mb-3 flex items-center gap-2">
        <span className="icon-tile h-9 w-9 bg-primary-soft text-primary ring-1 ring-primary/15">
          <Sprout className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <h2 id="my-crops" className="text-xl">
            {t('myCrops.title')}
          </h2>
          <p className="text-sm text-muted-foreground">{t('myCrops.subtitle')}</p>
        </div>
      </div>
      {crops.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-card/60 px-4 py-3 text-sm text-muted-foreground">
          {t('myCrops.empty')}
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {crops.map(({ farm, display }, index) => {
            const entry = display.entry;
            const taskDays = daysUntil(entry.nextTask?.date);
            const harvestDays = daysUntil(entry.expectedHarvestDate);
            const taskText = countdownText(t, taskDays, i18n.language);
            const tone = CROP_CARD_TONES[index % CROP_CARD_TONES.length];
            const tile = CROP_TILE_TONES[index % CROP_TILE_TONES.length];
            return (
              <Link
                key={`${farm.id}-${display.id ?? entry.name}`}
                to={cropHref(farm, display.id)}
                className={cn('block rounded-2xl border p-4 shadow-xs transition hover:shadow-md', tone)}
              >
                <div className="flex items-start gap-3">
                  <span className={cn('icon-tile h-11 w-11 shrink-0 ring-1', tile)}>
                    <Sprout className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-bold">
                      {entry.name}
                      {entry.variety ? (
                        <span className="ms-1.5 text-xs font-semibold text-muted-foreground">({entry.variety})</span>
                      ) : null}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">{farm.name}</p>
                  </div>
                  {entry.stage ? <CropStageBadge stage={entry.stage} className="shrink-0" /> : null}
                </div>
                <dl className="mt-3 space-y-1.5 text-sm">
                  {entry.plantingDate ? (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted-foreground">{t('common.plantingDate')}</dt>
                      <dd className="font-semibold">{formatDate(entry.plantingDate, i18n.language)}</dd>
                    </div>
                  ) : null}
                  {entry.nextTask ? (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted-foreground">
                        {t('myCrops.nextTask', { task: t(`cropTask.${entry.nextTask.type}`) })}
                      </dt>
                      <dd className={cn('font-semibold', taskDays !== null && taskDays < 0 ? 'text-danger' : undefined)}>
                        {taskText ?? t('common.notAvailable')}
                      </dd>
                    </div>
                  ) : null}
                  {harvestDays !== null ? (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted-foreground">{t('myCrops.harvest')}</dt>
                      <dd className="font-semibold">
                        {harvestDays < 0
                          ? t('myCrops.overdueBy', { value: formatNumber(-harvestDays, i18n.language) })
                          : harvestDays === 0
                            ? t('myCrops.dueToday')
                            : t('myCrops.harvestIn', { value: formatNumber(harvestDays, i18n.language) })}
                      </dd>
                    </div>
                  ) : null}
                </dl>
                {display.legacy ? (
                  <p className="mt-2 text-2xs text-muted-foreground">{t('myCrops.legacyHint')}</p>
                ) : null}
              </Link>
            );
          })}
        </div>
      )}
      <p className="mt-3 text-2xs text-muted-foreground">{t('myCrops.disclaimer')}</p>
    </section>
  );
}
