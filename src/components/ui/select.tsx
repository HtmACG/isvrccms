'use client';

import * as Select from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { fieldClass } from './input';

type Props = {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  className?: string;
};

// Radix 用空字符串表示清空，给界面选项加前缀，使“无声明”等空值仍可选。
export function SelectField({ label, value, options, onChange, className }: Props) {
  return (
    <Select.Root value={'v' + value} onValueChange={v => onChange(v.slice(1))}>
      <Select.Trigger aria-label={label} className={cn(fieldClass, 'flex h-9 items-center justify-between gap-2 text-left text-[13px] [&>span:first-child]:truncate', className)}>
        <Select.Value />
        <Select.Icon asChild><ChevronDown className="size-4 shrink-0 text-muted-foreground" /></Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content position="popper" sideOffset={5} collisionPadding={10}
          className="z-[320] max-h-[min(300px,var(--radix-select-content-available-height))] w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-md">
          <Select.Viewport>
            {options.map(option => (
              <Select.Item key={option.value} value={'v' + option.value}
                className="flex min-h-9 cursor-pointer items-center justify-between gap-2 rounded-md [overflow-wrap:anywhere] px-2.5 py-1.5 text-[13px] outline-none data-[highlighted]:bg-muted data-[state=checked]:bg-accent data-[state=checked]:text-primary-ink max-md:min-h-11">
                <Select.ItemText>{option.label}</Select.ItemText>
                <Select.ItemIndicator><Check className="size-4" /></Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
