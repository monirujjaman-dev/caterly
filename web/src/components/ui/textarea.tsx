import * as React from 'react';
import { cn } from '@/lib/cn';
import { controlClass } from './control';

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return <textarea data-slot="textarea" className={cn(controlClass, 'field-sizing-content min-h-16 resize-y py-2.5', className)} {...props} />;
}

export { Textarea };
