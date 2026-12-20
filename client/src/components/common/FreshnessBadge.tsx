import { useTranslation } from 'react-i18next';
import { Clock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { freshnessAge, isStale } from '@/lib/freshness';
import { cn } from '@/lib/utils';

/**
 * "Fetched x ago" badge for weather/forecast data. Turns warning
 * coloured (with a stale note) when the payload is older than the
 * freshness threshold, so old data never looks current.
 */
export function FreshnessBadge({
  fetchedAt,
  className,
}: {
  fetchedAt: string | null | undefined;
  className?: string;
}) {
  const { t } = useTranslation();
  if (!fetchedAt) return null;
  const age = freshnessAge(fetchedAt);
  if (!age) return null;
  const stale = isStale(fetchedAt);
  const ageText =
    age.unit === 'justNow'
      ? t('common.justNow')
      : t(`freshness.${age.unit === 'minutes' ? 'minutesAgo' : age.unit === 'hours' ? 'hoursAgo' : 'daysAgo'}`, {
          count: age.count,
        });
  return (
    <Badge
      variant={stale ? 'warning' : 'secondary'}
      className={cn('gap-1', className)}
      title={stale ? t('freshness.stale') : undefined}
    >
      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
      {t('freshness.fetched', { age: ageText })}
      {stale ? ` · ${t('freshness.stale')}` : ''}
    </Badge>
  );
}
