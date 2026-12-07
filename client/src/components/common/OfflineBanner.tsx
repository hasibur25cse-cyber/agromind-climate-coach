import { useTranslation } from 'react-i18next';
import { WifiOff } from 'lucide-react';
import { latestOfflineSavedAt, useOnlineStatus } from '@/lib/offlineCache';

/**
 * Shown only while the device is offline (Phase 4, package D). The app keeps
 * working from the last saved farm, risk, advice and weather data; the banner
 * says so and shows when that data was last updated.
 */
export function OfflineBanner() {
  const { t, i18n } = useTranslation();
  const online = useOnlineStatus();
  if (online) return null;

  const savedAt = latestOfflineSavedAt();
  const formatted = savedAt
    ? new Intl.DateTimeFormat(i18n.language === 'bn' ? 'bn-BD' : 'en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(savedAt))
    : null;

  return (
    <div
      role="status"
      className="mb-4 flex items-start gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm"
    >
      <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
      <p>
        <span className="font-semibold">{t('offline.title')}</span>{' '}
        <span className="text-muted-foreground">
          {t('offline.body')}
          {formatted ? ` ${t('offline.lastUpdated', { time: formatted })}` : ''}
        </span>
      </p>
    </div>
  );
}
