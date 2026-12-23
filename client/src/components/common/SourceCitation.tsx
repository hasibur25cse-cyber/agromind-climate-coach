import { useTranslation } from 'react-i18next';
import { BookOpen, ExternalLink, MapPin, Satellite } from 'lucide-react';
import type { RiskDataSource } from '@/api/types';
import { formatDateTime, safeExternalUrl } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export function SourceCitation({
  sources,
  className,
  compact = false,
}: {
  sources: RiskDataSource[];
  className?: string;
  compact?: boolean;
}) {
  const { t, i18n } = useTranslation();
  if (!sources?.length) {
    return <p className={cn('text-xs text-muted-foreground', className)}>{t('common.notAvailable')}</p>;
  }

  return (
    <ul className={cn('space-y-2', className)} aria-label={t('common.sources')}>
      {sources.map((source, index) => {
        const url = safeExternalUrl(source.url);
        const Icon = source.type === 'rule' ? BookOpen : Satellite;
        return (
          <li key={`${source.name}-${index}`} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <Icon className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
            <span className="min-w-0 break-all font-semibold text-foreground">{source.name}</span>
            {source.retrievedAt ? (
              <span>
                · {t('common.updated')} {formatDateTime(source.retrievedAt, i18n.language)}
              </span>
            ) : null}
            {source.locationKey ? (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3 w-3" aria-hidden="true" />
                {source.locationKey}
              </span>
            ) : null}
            {url && !compact ? (
              <a
                href={url}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-0.5 text-accent underline underline-offset-2"
              >
                {t('common.viewSource')}
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export function SourceLinkBadge({ url }: { url?: string | null }) {
  const { t } = useTranslation();
  const safe = safeExternalUrl(url);
  if (!safe) {
    return (
      <Badge variant="outline" className="text-muted-foreground">
        {t('advice.sourceMissing')}
      </Badge>
    );
  }
  return (
    <a
      href={safe}
      target="_blank"
      rel="noreferrer noopener"
      className="inline-flex items-center gap-1.5 rounded-full border border-accent/25 bg-accent-soft px-2.5 py-1 text-2xs font-semibold text-accent transition hover:bg-accent/15"
    >
      <ExternalLink className="h-3 w-3" aria-hidden="true" />
      {t('advice.sourceLink')}
    </a>
  );
}
