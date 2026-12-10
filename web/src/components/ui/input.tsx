import * as React from 'react';
import { cn } from '@/lib/cn';
import { controlClass } from './control';


function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return <input type={type} data-slot="input" className={cn(controlClass, 'h-11 py-2', className)} {...props} />;
}

export { Input };
