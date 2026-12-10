import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-semibold leading-none transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 active:translate-y-px [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default:
          'bg-gradient-to-b from-primary to-primary/92 text-primary-foreground shadow-sm ring-1 ring-inset ring-white/10 hover:from-primary/95 hover:to-primary hover:shadow-md',
        secondary:
          'bg-secondary text-secondary-foreground shadow-xs hover:bg-secondary/75',
        outline:
          'border border-line-strong/70 bg-card/80 text-foreground shadow-xs hover:border-primary/40 hover:bg-primary-soft/60',
        ghost: 'text-foreground hover:bg-muted hover:text-foreground',
        danger:
          'bg-gradient-to-b from-destructive to-destructive/90 text-destructive-foreground shadow-sm ring-1 ring-inset ring-white/10 hover:shadow-md',
        accent: 'bg-gradient-to-b from-accent to-accent/90 text-accent-foreground shadow-sm ring-1 ring-inset ring-white/10 hover:shadow-md',
        link: 'text-accent underline-offset-4 hover:text-accent/80 hover:underline',
      },
      size: {
        // Every size keeps a ≥44px tap target for elderly farmers.
        sm: 'min-h-11 px-3.5 text-[0.8125rem]',
        default: 'min-h-11 px-5 text-sm',
        lg: 'min-h-[3.25rem] px-7 text-base',
        icon: 'h-11 w-11',
        'icon-sm': 'h-11 w-11',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
  loadingLabel?: string;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant, size, asChild = false, loading = false, loadingLabel, disabled, children, ...props },
    ref,
  ) => {
    const Comp = asChild ? Slot : 'button';
    if (asChild) {
      return (
        <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props}>
          {children}
        </Comp>
      );
    }
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...props}
      >
        {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        {loading && loadingLabel ? loadingLabel : children}
      </Comp>
    );
  },
);
Button.displayName = 'Button';

export { Button, buttonVariants };
