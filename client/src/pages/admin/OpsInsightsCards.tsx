import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Bug, Timer } from 'lucide-react';
import { api } from '@/api/endpoints';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { formatDateTime, formatNumber } from '@/lib/utils';
import type { OfficerResponseBucket } from '@/api/types';

/**
 * Admin ops insights: latest browser (client) errors and officer
 * first-response statistics. Both show an honest "no data" state —
 * averages are null on the server when nothing was answered yet.
 */
export function OpsInsightsCards() {
  const { t, i18n } = useTranslation();
  const errorsQuery = useQuery({
    queryKey: ['admin', 'client-errors'],
    queryFn: () => api.admin.clientErrors(),
  });
  const statsQuery = useQuery({
    queryKey: ['admin', 'officer-response-stats'],
    queryFn: () => api.admin.officerResponseStats(),
  });

  const formatAvg = (bucket: OfficerResponseBucket): string => {
    if (bucket.avgFirstResponseMs === null) return t('admin.ops.noData');
    const minutes = Math.round(bucket.avgFirstResponseMs / 60_000);
    if (minutes < 60) return t('admin.ops.minutes', { value: formatNumber(minutes, i18n.language) });
    const hours = Math.round((minutes / 60) * 10) / 10;
    return t('admin.ops.hours', { value: formatNumber(hours, i18n.language) });
  };

  const stats = statsQuery.data;
  const errors = errorsQuery.data ?? [];

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Timer className="h-4 w-4 text-primary" aria-hidden="true" />
            {t('admin.ops.officerStatsTitle')}
          </CardTitle>
          <CardDescription>{t('admin.ops.officerStatsNote')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {statsQuery.isPending ? (
            <p className="text-muted-foreground">{t('common.loading')}</p>
          ) : statsQuery.isError || !stats || stats.overall.threads === 0 ? (
            <p className="text-muted-foreground">{t('admin.ops.officerStatsEmpty')}</p>
          ) : (
            <>
              <p>
                <span className="font-semibold">{t('admin.ops.avgResponse')}:</span>{' '}
                {formatAvg(stats.overall)} · {t('admin.ops.threads')}:{' '}
                {formatNumber(stats.overall.threads, i18n.language)} · {t('admin.ops.answered')}:{' '}
                {formatNumber(stats.overall.answered, i18n.language)} ·{' '}
                {t('admin.ops.unanswered')}: {formatNumber(stats.overall.unanswered, i18n.language)}
              </p>
              {stats.byOfficer.length > 0 ? (
                <ul className="space-y-1.5">
                  {stats.byOfficer.map((entry) => (
                    <li key={entry.officerId} className="flex flex-wrap justify-between gap-2">
                      <span>
                        {entry.name ?? t('admin.ops.officer')}
                        {entry.district ? (
                          <span className="text-muted-foreground"> · {entry.district}</span>
                        ) : null}
                      </span>
                      <span className="font-semibold">{formatAvg(entry)}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {stats.byDistrict.length > 0 ? (
                <div>
                  <p className="mb-1.5 font-semibold">{t('admin.ops.byDistrict')}</p>
                  <ul className="space-y-1.5">
                    {stats.byDistrict.map((entry) => (
                      <li key={entry.district} className="flex flex-wrap justify-between gap-2">
                        <span>
                          {entry.district}
                          <span className="text-muted-foreground">
                            {' '}
                            · {t('admin.ops.answered')} {formatNumber(entry.answered, i18n.language)}/
                            {formatNumber(entry.threads, i18n.language)}
                          </span>
                        </span>
                        <span className="font-semibold">{formatAvg(entry)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Bug className="h-4 w-4 text-destructive" aria-hidden="true" />
            {t('admin.ops.clientErrorsTitle')}
          </CardTitle>
          <CardDescription>{t('admin.ops.clientErrorsNote')}</CardDescription>
        </CardHeader>
        <CardContent className="text-sm">
          {errorsQuery.isPending ? (
            <p className="text-muted-foreground">{t('common.loading')}</p>
          ) : errorsQuery.isError || errors.length === 0 ? (
            <p className="text-muted-foreground">{t('admin.ops.clientErrorsEmpty')}</p>
          ) : (
            <ul className="max-h-80 space-y-3 overflow-y-auto">
              {errors.map((error) => (
                <li key={error.id} className="rounded-xl border border-border/70 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="danger">{error.kind}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(error.createdAt, i18n.language)}
                    </span>
                    <span className="text-xs text-muted-foreground">{error.url}</span>
                  </div>
                  <p className="mt-1.5 break-words font-medium">{error.message}</p>
                  {error.stack ? (
                    <pre className="mt-1 max-h-24 overflow-auto whitespace-pre-wrap break-words text-xs text-muted-foreground">
                      {error.stack}
                    </pre>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
