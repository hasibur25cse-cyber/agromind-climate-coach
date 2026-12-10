import type { LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

const tones = {
  default: 'bg-muted/80 text-muted-foreground ring-border/70',
  primary: 'bg-primary-soft text-primary ring-primary/15',
  accent: 'bg-accent-soft text-accent ring-accent/15',
  warning: 'bg-warning-soft text-warning ring-warning/15',
  danger: 'bg-destructive-soft text-destructive ring-destructive/15',
  success: 'bg-success-soft text-success ring-success/15',
  teal: 'bg-tab-backtest-soft text-tab-backtest ring-tab-backtest/15',
  lime: 'bg-tab-impact-soft text-tab-impact ring-tab-impact/15',
  blue: 'bg-tab-rotation-soft text-tab-rotation ring-tab-rotation/15',
  amber: 'bg-tab-fertilizer-soft text-tab-fertilizer ring-tab-fertilizer/15',
  clay: 'bg-clay-soft text-clay ring-clay/15',
  water: 'bg-water-soft text-water ring-water/15',
  risk: 'bg-tab-risk-soft text-tab-risk ring-tab-risk/15',
};

const rules = {
  default: 'from-muted-foreground/40',
  primary: 'from-primary/60',
  accent: 'from-accent/60',
  warning: 'from-warning/60',
  danger: 'from-destructive/60',
  success: 'from-success/60',
  teal: 'from-tab-backtest/60',
  lime: 'from-tab-impact/60',
  blue: 'from-tab-rotation/60',
  amber: 'from-tab-fertilizer/60',
  clay: 'from-clay/60',
  water: 'from-water/60',
  risk: 'from-tab-risk/60',
};

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'primary',
  className,
}: {
  label: string;
  value: string;
  hint?: string;
  icon?: LucideIcon;
  tone?: keyof typeof tones;
  className?: string;
}) {
  return (
    <Card className={cn('premium-card-hover group relative overflow-hidden p-5', className)}>
      <div
        className={cn('absolute inset-x-0 top-0 h-px bg-gradient-to-r to-transparent opacity-80', rules[tone])}
        aria-hidden="true"
      />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {/* No uppercase/letter-spacing: it breaks Bangla conjuncts. */}
          <p className="text-sm font-semibold text-muted-foreground">{label}</p>
          <p className="metric-value mt-2.5 text-3xl leading-none">{value}</p>
        </div>
        {Icon ? (
          <span className={cn('icon-tile h-11 w-11 rounded-full ring-1', tones[tone])}>
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
        ) : null}
      </div>
      {hint ? (
        <p className="mt-4 border-t border-border/70 pt-3 text-xs leading-5 text-muted-foreground">{hint}</p>
      ) : null}
    </Card>
  );
}
