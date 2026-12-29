import * as React from 'react';
import { cn } from '@/lib/utils';

export const fieldClass = 'min-w-0 w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground enabled:hover:border-primary/35 focus:border-primary/70 focus:ring-[3px] focus:ring-primary/10 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60';

export const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<'input'>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(fieldClass, 'flex h-9', className)}
      {...props}
    />
  ),
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<'textarea'>>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(fieldClass, 'flex min-h-24 resize-y py-2', className)}
      {...props}
    />
  ),
);
Textarea.displayName = 'Textarea';