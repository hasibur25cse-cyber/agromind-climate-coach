import * as React from 'react';
import { cn } from '@/lib/utils';

const Label = React.forwardRef<HTMLLabelElement, React.LabelHTMLAttributes<HTMLLabelElement>>(
  ({ className, ...props }, ref) => (
    <label
      ref={ref}
      className={cn('block text-sm font-semibold leading-6 text-foreground', className)}
      {...props}
    />
  ),
);
Label.displayName = 'Label';

function FieldHint({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('mt-1.5 text-xs leading-5 text-muted-foreground', className)} {...props} />;
}

function FieldError({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p role="alert" className={cn('mt-1.5 flex items-start gap-1.5 text-xs font-medium text-destructive', className)} {...props} />
  );
}

function RequiredMark() {
  return (
    <span className="ms-0.5 text-destructive" aria-hidden="true">
      *
    </span>
  );
}

export { Label, FieldHint, FieldError, RequiredMark };
