import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-2xs font-semibold leading-none shadow-[0_1px_0_hsl(0_0%_100%/0.4)_inset] transition-colors',
  {
    variants: {
      variant: {
        default: 'border-primary/20 bg-primary-soft text-primary',
        secondary: 'border-border bg-secondary text-secondary-foreground',
        outline: 'border-border bg-transparent text-muted-foreground',
        success: 'border-success/25 bg-success-soft text-success',
        warning: 'border-warning/25 bg-warning-soft text-warning',
        danger: 'border-destructive/25 bg-destructive-soft text-destructive',
        accent: 'border-accent/25 bg-accent-soft text-accent',
        riskLow: 'border-risk-low/30 bg-risk-low-soft text-risk-low',
        riskModerate: 'border-risk-moderate/30 bg-risk-moderate-soft text-risk-moderate',
        riskHigh: 'border-risk-high/30 bg-risk-high-soft text-risk-high',
        riskUnknown: 'border-risk-unknown/30 bg-risk-unknown-soft text-risk-unknown',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
