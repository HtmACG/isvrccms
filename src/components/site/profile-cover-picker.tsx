'use client';
import * as React from 'react';
import { HardDrive, Image as ImageIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSite } from '@/components/site-provider';
import { DEFAULT_PROFILE_COVERS, isCoverColor } from '@/lib/profile-covers';
import { cn } from '@/lib/utils';

/* 个人主页背景选择器：PC 设置弹窗与手机设置页共用。
   普通用户：3 个平台默认封面 + 自定义纯色；创作者另可上传自定义封面 / 从云盘选择 */
export function ProfileCoverPicker({ value, onChange, isCreator, maxMb, onUpload, onDrive }: {
  value: string; onChange: (v: string) => void; isCreator: boolean; maxMb: number; onUpload: () => void; onDrive: () => void;
}) {
  const site = useSite();
  const covers = site?.site?.profileCovers?.length ? site.site.profileCovers : DEFAULT_PROFILE_COVERS;
  const color = isCoverColor(value);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {covers.map((url, index) => (
          <button key={url} type="button" onClick={() => onChange(url)} aria-label={`默认封面 ${index + 1}`} aria-pressed={value === url} title="平台默认封面" className={cn('h-12 w-20 max-md:w-[calc(25%-6px)] shrink-0 overflow-hidden rounded-md border-2 transition-colors', value === url ? 'border-primary' : 'border-transparent hover:border-border')}>
            <img src={url} alt="" className="size-full object-cover" />
          </button>
        ))}
        <label title="自定义纯色" className={cn('flex h-12 w-20 max-md:w-[calc(25%-6px)] shrink-0 cursor-pointer items-center justify-center gap-1 max-md:gap-0.5 rounded-md border-2 transition-colors', color ? 'border-primary' : 'border-dashed border-border hover:border-primary/40')} style={color ? { background: value } : undefined}>
          <input aria-label="自定义背景颜色" type="color" value={color ? value : '#eaf2ff'} onChange={(e) => onChange(e.target.value)} className="size-5 cursor-pointer border-0 bg-transparent p-0" />
          <span className={cn('text-xs', color ? 'text-white mix-blend-difference' : 'text-muted-foreground')}>纯色</span>
        </label>
        {isCreator ? (
          <>
            <Button variant="secondary" size="sm" onClick={onUpload}><ImageIcon />上传封面</Button>
            <Button variant="secondary" size="sm" onClick={onDrive}><HardDrive />云盘选择</Button>
          </>
        ) : null}
        {value ? <Button variant="ghost" size="sm" onClick={() => onChange('')}>清除</Button> : null}
      </div>
      {isCreator && <p className="mt-1.5 text-xs text-muted-foreground">上传大小不超过 {maxMb} MB</p>}
    </div>
  );
}
