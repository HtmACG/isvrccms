/** 站内上传图片的缩略图工具：配合 /api/thumb（sharp Lanczos3 高质量缩放 + WebP + 服务端缓存）。
 *  浏览器把 4K 原图 / 512px 头像直接缩到几十像素时只会做简单插值，线稿与细节容易出锯齿；
 *  给 <img> 配 srcset + sizes 后，浏览器会按容器尺寸与屏幕像素比（1x / 2x / 3x）挑最合适的档位。 */

/** 与服务端 /api/thumb 的 WIDTHS 保持一致的宽度档位 */
export const THUMB_WIDTHS = [32, 48, 64, 96, 128, 144, 160, 192, 240, 256, 320, 384, 480, 512, 640, 720, 800, 960, 1024, 1280, 1600] as const;
/** 头像这类小图（通常 16~72px 显示）只用到这些档位（144 = 72px × 2 倍屏） */
export const AVATAR_WIDTHS = [32, 48, 64, 96, 128, 144, 192, 256, 384, 512] as const;
/** 卡片 / 列表 / 云盘瀑布流缩略图档位 */
export const MEDIA_WIDTHS = [160, 240, 320, 480, 640, 960, 1280] as const;

const THUMBABLE = /\.(png|jpe?g|webp)$/i;

/** 仅站内 /uploads/ 下的 jpg / jpeg / png / webp 可走缩略图（gif 保动画、svg 维持原图） */
export function canThumb(src: string | null | undefined): src is string {
  if (!src) return false;
  const clean = src.split('?')[0].split('#')[0];
  return clean.startsWith('/uploads/') && THUMBABLE.test(clean);
}

/** 单张缩略图地址：square=true 时按 cover 居中裁成 w×w 正方形（用于头像、方形宫格） */
export function thumbUrl(src: string, w: number, opts?: { square?: boolean }): string {
  const q = new URLSearchParams({ src, w: String(w) });
  if (opts?.square) { q.set('h', String(w)); q.set('fit', 'cover'); }
  return `/api/thumb?${q.toString()}`;
}

/** 生成 srcset；调用方仍需配 sizes（缺省会按 100vw 取最大档位） */
export function thumbSrcSet(src: string | null | undefined, widths: readonly number[], opts?: { square?: boolean }): string | undefined {
  if (!canThumb(src)) return undefined;
  // 先按宽度升序去重，保证浏览器按从小到大的候选表选择
  const list = Array.from(new Set(widths)).sort((a, b) => a - b);
  return list.map((w) => `${thumbUrl(src, w, opts)} ${w}w`).join(', ');
}