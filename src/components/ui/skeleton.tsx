import * as React from 'react';
import { cn } from '@/lib/utils';

/** 基础骨架块：只做尺寸占位，具体形状由调用方通过 className 控制 */
export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden {...props} className={cn('skeleton', className)} />;
}
