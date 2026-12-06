import type { ReactNode } from 'react';
import { Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';

export type SummaryTone = 'risk' | 'advice' | 'backtest' | 'impact' | 'rotation' | 'fertilizer';

const bannerClasses: Record<SummaryTone, string> = {
  risk: 'border-tab-risk/25 bg-tab-risk-soft/50',
  advice: 'border-tab-advice/25 bg-tab-advice-soft/50',
  backtest: 'border-tab-backtest/25 bg-tab-backtest-soft/50',
  impact: 'border-tab-impact/25 bg-tab-impact-soft/50',
  rotation: 'border-tab-rotation/25 bg-tab-rotation-soft/50',
  fertilizer: 'border-tab-fertilizer/25 bg-tab-fertilizer-soft/50',
};

const iconClasses: Record<SummaryTone, string> = {
  risk: 'text-tab-risk',
  advice: 'text-tab-advice',
  backtest: 'text-tab-backtest',
  impact: 'text-tab-impact',
  rotation: 'text-tab-rotation',
  fertilizer: 'text-tab-fertilizer',
};

/**
 * One-line plain-language summary shown at the top of each farm tab
 * (Phase 1 simplification): the single most important takeaway, in the
 * tab's own v3 tone, before the detailed content below it.
 */
export function SummaryBanner({ tone, children }: { tone: SummaryTone; children: ReactNode }) {
  return (
    <div
      role="note"
      className={cn('flex items-start gap-3 rounded-2xl border px-4 py-3 shadow-xs', bannerClasses[tone])}
    >
      <Sparkles className={cn('mt-1 h-5 w-5 shrink-0', iconClasses[tone])} aria-hidden="true" />
      <p className="text-base font-semibold leading-7">{children}</p>
    </div>
  );
}
