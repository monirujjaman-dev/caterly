import * as React from 'react';
import { ChevronDownIcon } from 'lucide-react';
import { cn } from '@/lib/cn';
import { controlClass } from './control';

/** shadcn NativeSelect: a real <select> (best on phones and for screen readers), styled as a control. */
function NativeSelect({
  className,
  size = 'default',
  ...props
}: Omit<React.ComponentProps<'select'>, 'size'> & { size?: 'sm' | 'default' }) {
  return (
    <div className="group/native-select relative w-full min-w-0 data-[size=sm]:w-auto" data-slot="native-select-wrapper" data-size={size}>
      <select
        data-slot="native-select"
        data-size={size}
        className={cn(
          controlClass,
          'min-h-11 cursor-pointer appearance-none py-2 pr-9 data-[size=sm]:min-h-9 data-[size=sm]:py-1 data-[size=sm]:text-sm',
          className,
        )}
        {...props}
      />
      <ChevronDownIcon
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
    </div>
  );
}

export { NativeSelect };
