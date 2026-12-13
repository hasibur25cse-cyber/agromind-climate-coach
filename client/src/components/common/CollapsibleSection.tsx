import type { ReactNode } from 'react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { cn } from '@/lib/utils';

/**
 * Phase 2 (package A2): detailed information blocks stay COLLAPSED behind one
 * clear header — the full content is shown only after the farmer clicks.
 * Use for data sources, evidence, methodology and other dense detail blocks;
 * never for primary at-a-glance content (summaries, today's tasks, risk level).
 */
export function CollapsibleSection({
  title,
  description,
  icon,
  children,
  defaultOpen = false,
  onOpenChange,
  className,
  contentClassName,
}: {
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  /** Lets a card fetch its data only once expanded (A2 + lazy data). */
  onOpenChange?: (open: boolean) => void;
  className?: string;
  contentClassName?: string;
}) {
  return (
    <Accordion
      type="single"
      collapsible
      defaultValue={defaultOpen ? 'details' : undefined}
      onValueChange={(value) => onOpenChange?.(value === 'details')}
      className={cn('rounded-2xl border border-border/80 border-s-4 border-s-[hsl(43_75%_55%)] bg-card px-4 shadow-xs dark:border-s-[hsl(43_60%_45%)]', className)}
    >
      <AccordionItem value="details" className="border-b-0">
        <AccordionTrigger className="min-h-11 py-3.5 text-sm hover:text-foreground">
          <span className="flex min-w-0 items-center gap-2">
            {icon}
            <span className="min-w-0">
              <span className="block truncate font-semibold">{title}</span>
              {description ? (
                <span className="block truncate text-xs font-normal text-muted-foreground">{description}</span>
              ) : null}
            </span>
          </span>
        </AccordionTrigger>
        <AccordionContent className={cn('pb-4 pe-0', contentClassName)}>{children}</AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
