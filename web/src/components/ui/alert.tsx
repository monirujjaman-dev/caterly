import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/cn';

/* Inline alert in the status pairs. Text plus icon, never colour alone. */
const alertVariants = cva(
  'relative flex w-full items-start gap-3 rounded-md border px-4 py-3 text-base [&>svg]:mt-0.5 [&>svg]:shrink-0 [&>svg]:text-current',
  {
    variants: {
      tone: {
        success: 'border-success/20 bg-success-tint text-success',
        warning: 'border-warning/20 bg-warning-tint text-warning',
        danger: 'border-danger/20 bg-danger-tint text-danger',
        info: 'border-info/20 bg-info-tint text-info',
        neutral: 'border-border bg-neutral-tint text-neutral',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

function Alert({ className, tone, ...props }: React.ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  return <div data-slot="alert" data-tone={tone} className={cn(alertVariants({ tone }), className)} {...props} />;
}

function AlertTitle({ className, ...props }: React.ComponentProps<'p'>) {
  return <p data-slot="alert-title" className={cn('font-semibold', className)} {...props} />;
}

function AlertDescription({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="alert-description" className={cn('[&_p]:leading-normal', className)} {...props} />;
}

export { Alert, AlertTitle, AlertDescription };
