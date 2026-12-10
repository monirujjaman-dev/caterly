import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import { cn } from '@/lib/cn';

/*
 * shadcn/ui Button, tuned to DESIGN.md: 44 px targets, 16 px labels, Pass Green as the one
 * "go" colour, a 0.98 press scale, and the global 3 px Focus Blue ring.
 */
const buttonVariants = cva(
  [
    'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md border border-transparent font-medium whitespace-nowrap no-underline touch-manipulation',
    'transition-[background-color,color,border-color,transform] duration-150 ease-out active:enabled:scale-[0.98] motion-reduce:active:scale-100',
    'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring',
    'disabled:cursor-not-allowed disabled:opacity-55 aria-busy:cursor-progress aria-busy:opacity-80',
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  ].join(' '),
  {
    variants: {
      variant: {
        /** The single primary action on a screen. */
        default: 'bg-primary text-primary-foreground hover:enabled:bg-primary-hover',
        /** Outlined in Pass Green: a real action that is not the main one. */
        secondary: 'border-primary bg-card text-primary hover:enabled:bg-accent hover:enabled:text-accent-foreground',
        /** Neutral outline for utility actions (filters, demo controls, pagination). */
        outline: 'border-input bg-card text-foreground hover:enabled:bg-background',
        ghost: 'text-foreground hover:enabled:bg-muted',
        /** Tertiary: text only. */
        link: 'px-2 text-primary underline-offset-4 hover:enabled:underline',
        /** Destructive or financial confirmations only. */
        destructive: 'bg-destructive text-primary-foreground hover:enabled:brightness-90',
      },
      size: {
        default: 'min-h-11 px-4 py-2.5 text-base leading-tight',
        sm: 'min-h-9 px-3 py-1 text-sm pointer-coarse:min-h-11 [&_svg:not([class*=\'size-\'])]:size-4',
        icon: 'size-11',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

function Button({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  type = 'button',
  ...props
}: React.ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      type={asChild ? undefined : type}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

// eslint-disable-next-line react-refresh/only-export-components -- shadcn convention: variants are reused by links.
export { Button, buttonVariants };
