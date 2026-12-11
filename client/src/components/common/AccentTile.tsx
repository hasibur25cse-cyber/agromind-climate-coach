import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Earthy accent tile language (plan-2 design track, user-approved preview):
 * mustard / terracotta / teal / brown / leaf tints matching the agriculture
 * theme. Flat colour only — no gradients or glows. Used for assistant quick
 * actions, community tabs, crop stages and section headers across
 * farmer / officer / admin so all three share one colour language.
 */
export type AccentTone = 'mustard' | 'terracotta' | 'teal' | 'brown' | 'leaf';

export const ACCENT_TONES: AccentTone[] = ['mustard', 'terracotta', 'teal', 'brown', 'leaf'];

const TONE_CLASSES: Record<AccentTone, string> = {
  mustard:
    'bg-[hsl(43_88%_88%)] text-[hsl(36_82%_28%)] ring-[hsl(40_70%_60%)]/40 dark:bg-[hsl(40_45%_18%)] dark:text-[hsl(43_88%_72%)]',
  terracotta:
    'bg-[hsl(16_72%_90%)] text-[hsl(14_65%_34%)] ring-[hsl(16_60%_62%)]/40 dark:bg-[hsl(14_40%_19%)] dark:text-[hsl(18_80%_74%)]',
  teal:
    'bg-[hsl(174_48%_88%)] text-[hsl(176_55%_24%)] ring-[hsl(174_40%_55%)]/40 dark:bg-[hsl(176_38%_17%)] dark:text-[hsl(172_55%_70%)]',
  brown:
    'bg-[hsl(28_45%_89%)] text-[hsl(26_48%_30%)] ring-[hsl(28_38%_60%)]/40 dark:bg-[hsl(26_35%_19%)] dark:text-[hsl(30_55%_74%)]',
  leaf:
    'bg-[hsl(120_38%_88%)] text-[hsl(132_48%_26%)] ring-[hsl(125_35%_55%)]/40 dark:bg-[hsl(132_32%_17%)] dark:text-[hsl(120_45%_72%)]',
};

export function accentToneClasses(tone: AccentTone): string {
  return TONE_CLASSES[tone];
}

export function AccentTile({
  tone,
  children,
  className,
}: {
  tone: AccentTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'icon-tile h-10 w-10 shrink-0 ring-1',
        TONE_CLASSES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Small coloured dot for tab labels. */
export function AccentDot({ tone, className }: { tone: AccentTone; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block h-2.5 w-2.5 shrink-0 rounded-full ring-1', TONE_CLASSES[tone], className)}
    />
  );
}
