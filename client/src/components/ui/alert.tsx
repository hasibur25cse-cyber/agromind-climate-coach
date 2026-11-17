import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { cn } from '@/lib/utils';

const alertVariants = cva('relative flex w-full gap-3 rounded-xl border p-4 text-start', {
  variants: {
    variant: {
      default: 'border-border bg-muted/60 text-foreground',
      info: 'border-accent/25 bg-accent-soft text-foreground',
      success: 'border-success/25 bg-success-soft text-foreground',
      warning: 'border-warning/25 bg-warning-soft text-foreground',
      danger: 'border-destructive/25 bg-destructive-soft text-foreground',
    },
  },
  defaultVariants: { variant: 'default' },
});

const icons = {
  default: Info,
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: AlertCircle,
};

const iconColors = {
  default: 'text-muted-foreground',
  info: 'text-accent',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-destructive',
};

export interface AlertProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'>,
    VariantProps<typeof alertVariants> {
  title?: React.ReactNode;
  hideIcon?: boolean;
}

const Alert = React.forwardRef<HTMLDivElement, AlertProps>(
  ({ className, variant = 'default', title, hideIcon, children, ...props }, ref) => {
    const Icon = icons[variant ?? 'default'];
    return (
      <div
        ref={ref}
        role={variant === 'danger' ? 'alert' : 'status'}
        className={cn(alertVariants({ variant }), className)}
        {...props}
      >
        {!hideIcon ? <Icon className={cn('mt-0.5 h-5 w-5 shrink-0', iconColors[variant ?? 'default'])} aria-hidden="true" /> : null}
        <div className="min-w-0 flex-1">
          {title ? <p className="font-semibold leading-6">{title}</p> : null}
          {children ? <div className={cn('text-sm leading-6 text-muted-foreground', title && 'mt-0.5')}>{children}</div> : null}
        </div>
      </div>
    );
  },
);
Alert.displayName = 'Alert';

export { Alert, alertVariants };
