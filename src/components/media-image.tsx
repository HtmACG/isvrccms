'use client';
import * as React from 'react';
import { ImageOff } from 'lucide-react';
import { MEDIA_WIDTHS, thumbSrcSet } from '@/lib/thumb';
import { cn } from '@/lib/utils';

/** 卡片 / 列表里的媒体默认显示宽度（≈ 300~340px）；调用方可按实际布局传 sizes 覆盖 */
const DEFAULT_SIZES = '(max-width: 640px) 92vw, (max-width: 1024px) 46vw, 340px';

/** 媒体加载失败占位：图标 + 文案；compact 仅图标（小缩略图）；dark 用于深色展台（预览 / 弹窗） */
export function MediaFailure({ className, compact = false, dark = false }: { className?: string; compact?: boolean; dark?: boolean }) {
  return (
    <span role="img" aria-label="媒体加载失败" className={cn('grid size-full place-items-center', dark ? 'bg-white/5 text-white/50' : 'bg-muted text-muted-foreground/60', className)}>
      <span className="flex flex-col items-center gap-1 py-2">
        <ImageOff className={compact ? 'size-4' : 'size-6'} />
        {compact ? null : <span className="text-[11px] leading-4">媒体加载失败</span>}
      </span>
    </span>
  );
}

/** 内容图片统一入口：加载失败自动换为「媒体加载失败」占位，不留空白 / 浏览器碎图标。
 *  站内上传的位图自动附带 srcset（/api/thumb 的高质量缩略图）+ sizes，按容器宽度与屏幕 DPR 选用合适档位，
 *  避免 4K 原图/大图被浏览器直接缩到小卡片里产生锯齿；大图预览（可放大）与 gif/svg 传 noThumb 关闭。 */
export function MediaImage({
  src,
  alt = '',
  className,
  fallbackClassName,
  compact = false,
  dark = false,
  sizes,
  noThumb = false,
  thumbSquare = false,
  onError,
  ...rest
}: React.ImgHTMLAttributes<HTMLImageElement> & { fallbackClassName?: string; compact?: boolean; dark?: boolean; sizes?: string; noThumb?: boolean; thumbSquare?: boolean }) {
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => { setFailed(false); }, [src]);
  if (failed || !src) return <MediaFailure compact={compact} dark={dark} className={cn(className, fallbackClassName)} />;
  const srcSet = noThumb || typeof src !== 'string' ? undefined : thumbSrcSet(src, MEDIA_WIDTHS, { square: thumbSquare });
  return (
    <img
      src={src}
      alt={alt}
      className={className}
      srcSet={srcSet}
      sizes={srcSet ? (sizes || DEFAULT_SIZES) : undefined}
      {...rest}
      onError={(e) => { setFailed(true); onError?.(e); }}
    />
  );
}