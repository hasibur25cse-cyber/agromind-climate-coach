import { useTranslation } from 'react-i18next';
import { ArrowRight, CloudRain, Droplets, Flame, ScanLine } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { RiskBadge } from '@/components/common/RiskBadge';
import { cn } from '@/lib/utils';

const rows = [
  { key: 'heat', icon: Flame },
  { key: 'rain', icon: CloudRain },
  { key: 'drought', icon: Droplets },
] as const;

export function RiskPreview({ className }: { className?: string }) {
  const { t } = useTranslation();

  return (
    <div
      className={cn(
        'relative transition-transform duration-300 ease-out hover:-translate-y-1 motion-reduce:hover:translate-y-0',
        className,
      )}
    >
      <Card className="overflow-hidden border-border/80 bg-card/95 shadow-lg backdrop-blur">
        <div className="flex items-center justify-between gap-3 border-b border-border/70 bg-muted/40 px-4 py-3">
          <div className="flex items-center gap-2">
            <ScanLine className="h-4 w-4 text-accent" aria-hidden="true" />
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">
              {t('landing.preview.label')}
            </p>
          </div>
          <Badge variant="outline" className="border-accent/30 bg-accent-soft text-accent">
            {t('landing.preview.previewTag')}
          </Badge>
        </div>

        <div className="space-y-4 p-4 sm:p-5">
          <div>
            <p className="text-sm font-semibold">{t('landing.preview.farmName')}</p>
            <p className="mt-0.5 text-2xs text-muted-foreground">{t('landing.preview.note')}</p>
          </div>

          <div className="space-y-2">
            <p className="text-2xs font-bold uppercase tracking-[0.12em] text-muted-foreground">
              {t('landing.preview.riskTitle')}
            </p>
            {rows.map((row, index) => {
              const Icon = row.icon;
              return (
                <div
                  key={row.key}
                  className="flex items-center gap-2.5 rounded-lg border border-border/70 bg-background/50 px-3 py-2.5"
                >
                  <span
                    className="grid h-7 w-7 place-items-center rounded-md bg-muted text-muted-foreground motion-reduce:animate-none motion-safe:animate-pulse-soft"
                    style={{ animationDelay: `${index * 0.55}s` }}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1 text-xs font-semibold">{t(`landing.preview.${row.key}`)}</span>
                  <span className="text-sm font-bold tabular-nums text-muted-foreground" aria-hidden="true">
                    {t('landing.preview.placeholder')}
                  </span>
                  <RiskBadge level="unknown" className="px-2 py-0.5 text-[0.6rem]" />
                </div>
              );
            })}
          </div>

          <div className="rounded-lg border border-dashed border-border bg-muted/30 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-2xs font-bold uppercase tracking-[0.12em] text-muted-foreground">
                {t('landing.preview.actionTitle')}
              </p>
              <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            </div>
            <p className="mt-1.5 text-xs leading-6 text-muted-foreground">{t('landing.preview.actionPlaceholder')}</p>
          </div>

          <div className="flex items-center justify-between text-2xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
              {t('landing.preview.sourceLabel')}: NASA POWER
            </span>
            <span>{t('common.confidence')}: {t('landing.preview.placeholder')}</span>
          </div>
        </div>
      </Card>
      <div className="absolute -inset-x-6 -bottom-6 -z-10 h-24 rounded-full bg-primary/10 blur-2xl" aria-hidden="true" />
    </div>
  );
}
