import * as React from 'react';
import { cn } from '@/lib/utils';

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-lg border border-border bg-card shadow-pop', className)} {...props} />;
}

export function Badge({
  className,
  variant = 'soft',
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { variant?: 'soft' | 'outline' | 'primary' | 'success' | 'warning' }) {
  const styles = {
    soft: 'bg-muted text-muted-foreground',
    outline: 'border border-border text-muted-foreground',
    primary: 'bg-primary/10 text-primary',
    success: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/30 dark:text-emerald-400',
    warning: 'bg-amber-50 text-amber-600 dark:bg-amber-950/30 dark:text-amber-400',
  };
  return <span className={cn('inline-flex items-center rounded-sm px-2 py-0.5 text-[11px] leading-4', styles[variant], className)} {...props} />;
}