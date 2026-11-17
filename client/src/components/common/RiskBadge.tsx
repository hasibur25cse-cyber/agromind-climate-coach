import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  CircleHelp,
  CloudRain,
  Droplets,
  Flame,
  OctagonAlert,
  Snowflake,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { RiskLevel, RiskType } from '@/api/types';

const levelStyles: Record<RiskLevel | 'unknown', string> = {
  low: 'border-risk-low/35 bg-risk-low-soft text-risk-low',
  moderate: 'border-risk-moderate/35 bg-risk-moderate-soft text-risk-moderate',
  high: 'border-risk-high/35 bg-risk-high-soft text-risk-high',
  unknown: 'border-risk-unknown/35 bg-risk-unknown-soft text-risk-unknown',
};

const levelIcons: Record<RiskLevel | 'unknown', LucideIcon> = {
  low: CheckCircle2,
  moderate: TriangleAlert,
  high: OctagonAlert,
  unknown: CircleHelp,
};

export const riskTypeIcons: Record<RiskType | 'unknown', LucideIcon> = {
  heat: Flame,
  heavy_rain: CloudRain,
  drought: Droplets,
  cold_wave: Snowflake,
  unknown: CircleHelp,
};

export function RiskBadge({
  level,
  className,
  size = 'default',
}: {
  level: RiskLevel | 'unknown';
  className?: string;
  size?: 'default' | 'lg';
}) {
  const { t } = useTranslation();
  const Icon = levelIcons[level];
  return (
    <Badge
      variant="outline"
      className={cn(
        'gap-1.5 border font-semibold',
        levelStyles[level],
        size === 'lg' && 'px-3 py-1.5 text-xs',
        className,
      )}
      data-risk-level={level}
    >
      <Icon className={cn('shrink-0', size === 'lg' ? 'h-4 w-4' : 'h-3.5 w-3.5')} aria-hidden="true" />
      <span>{t(`riskLevel.${level}`)}</span>
      <span className="sr-only">{t('common.level')}</span>
    </Badge>
  );
}

export function RiskTypeIcon({
  type,
  className,
}: {
  type: RiskType | 'unknown';
  className?: string;
}) {
  const Icon = riskTypeIcons[type] ?? CircleHelp;
  return <Icon className={cn('h-5 w-5', className)} aria-hidden="true" />;
}

export function riskSurfaceClass(level: RiskLevel | 'unknown' | undefined): string {
  return levelStyles[level ?? 'unknown'];
}

export function ConfidenceBadge({ level }: { level: RiskLevel | 'unknown' }) {
  const { t } = useTranslation();
  const colors: Record<RiskLevel | 'unknown', string> = {
    low: 'border-warning/30 bg-warning-soft text-warning',
    moderate: 'border-accent/30 bg-accent-soft text-accent',
    high: 'border-success/30 bg-success-soft text-success',
    unknown: 'border-border bg-muted text-muted-foreground',
  };
  return (
    <Badge variant="outline" className={cn('gap-1.5', colors[level])} title={t('common.confidence')}>
      <span
        className="h-1.5 w-1.5 rounded-full bg-current"
        aria-hidden="true"
      />
      {t('common.confidence')}: {t(`confidence.${level}`)}
    </Badge>
  );
}
