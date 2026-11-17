import * as React from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: React.ReactNode;
  description?: React.ReactNode;
}

const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, label, description, id, ...props }, ref) => {
    const inputRef = ref;
    const generatedId = React.useId();
    const inputId = id ?? generatedId;
    return (
      <div className={cn('flex items-start gap-3', className)}>
        <span className="relative mt-0.5 grid shrink-0">
          <input
            ref={inputRef}
            id={inputId}
            type="checkbox"
            className="peer h-6 w-6 cursor-pointer appearance-none rounded-md border-2 border-input bg-card transition-colors checked:border-primary checked:bg-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-destructive"
            aria-describedby={description ? `${inputId}-description` : undefined}
            {...props}
          />
          <Check
            className="pointer-events-none absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 text-primary-foreground opacity-0 transition-opacity peer-checked:opacity-100"
            aria-hidden="true"
          />
        </span>
        {label || description ? (
          <span className="min-w-0">
            {label ? (
              <label htmlFor={inputId} className="cursor-pointer text-sm leading-6 text-foreground">
                {label}
              </label>
            ) : null}
            {description ? (
              <span id={`${inputId}-description`} className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                {description}
              </span>
            ) : null}
          </span>
        ) : null}
      </div>
    );
  },
);
Checkbox.displayName = 'Checkbox';

export { Checkbox };
