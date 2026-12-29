'use client';
import * as React from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { MEDIA_WIDTHS, thumbSrcSet } from '@/lib/thumb';
import { cn } from '@/lib/utils';

/** 默认显示宽度（云盘弹窗 / 移动端页面的瀑布流、宫格都在这个量级）；调用方可按实际布局覆盖 */
const DEFAULT_SIZES = '(max-width: 640px) 45vw, (max-width: 1024px) 30vw, 220px';

/**
 * 云盘图片渲染：占位图标只在加载完成前 / 加载失败时显示。
 * 透明 PNG 加载完成后不再垫图标，避免图标从透明区域透出来。
 * 站内上传的位图自动生成 srcset（sharp 高质量缩略图），按容器与 DPR 挑选合适档位，避免大图直接缩到小尺寸产生锯齿。
 */
export function MediaImage({
  src,
  alt,
  className,
  iconClassName,
  sizes,
  thumbSquare = false,
}: {
  src: string;
  alt: string;
  className?: string;
  iconClassName?: string;
  sizes?: string;
  /** 方形裁切容器（如头像选择宫格）传 true：服务端直接按 cover 居中裁成 w×w，避免浏览器再二次裁切 */
  thumbSquare?: boolean;
}) {
  const [state, setState] = React.useState<'loading' | 'ok' | 'error'>('loading');
  React.useEffect(() => { setState('loading'); }, [src]);
  const srcSet = thumbSrcSet(src, MEDIA_WIDTHS, { square: thumbSquare });
  return (
    <>
      {state !== 'ok' ? (
        <span className="absolute inset-0 grid place-items-center text-muted-foreground"><ImageIcon className={cn('size-6', iconClassName)} /></span>
      ) : null}
      <img
        src={src}
        srcSet={srcSet}
        sizes={srcSet ? (sizes || DEFAULT_SIZES) : undefined}
        alt={alt}
        loading="lazy"
        decoding="async"
        onLoad={() => setState('ok')}
        onError={() => setState('error')}
        className={cn('relative block h-auto w-full', state === 'loading' && 'opacity-0', state === 'error' && 'hidden', className)}
      />
    </>
  );
}