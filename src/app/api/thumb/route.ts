import type { NextRequest } from 'next/server';
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/* 站内上传图片的按需缩略图：
 * 浏览器把 4K 原图 / 512px 头像直接缩到几十像素时只会做简单插值，线稿与细节会出锯齿；
 * 这里用 sharp（Lanczos3）按显示尺寸高质量缩小并缓存为 WebP，前端通过 srcset/sizes 让浏览器
 * 选到与显示尺寸匹配的档位（1x / 2x / 3x 屏都拿到接近 1:1 的像素）。
 * 只处理 /uploads/ 下的 jpg / jpeg / png / webp；任何异常都回退原图，保证 <img srcset> 永不裂图。 */
const WIDTHS = [32, 48, 64, 96, 128, 144, 160, 192, 240, 256, 320, 384, 480, 512, 640, 720, 800, 960, 1024, 1280, 1600];
const TYPES: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const FITS = new Set(['cover', 'inside', 'contain']);
const CACHE_DIR = process.env.THUMB_CACHE_DIR || path.join(os.tmpdir(), 'isvrcms-thumb-cache');
const IMMUTABLE = 'public, max-age=31536000, immutable';
/** PNG 原图优先输出无损 WebP；单张超过该体积时改用高质量有损，避免缩略图比原图还大 */
const LOSSLESS_LIMIT = 240 * 1024;

/** 把请求宽度向上取整到最近的档位，限制档位数量，避免任意尺寸把缓存撑爆 */
const snap = (v: string | null, max = 1600) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 16) return null;
  return WIDTHS.find((w) => w >= n) ?? max;
};

const bad = (msg: string, status = 400) => new Response(msg, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const src = sp.get('src') || '';
  // 仅站内上传目录的位图（gif 需保动画、svg 有安全约束，均不在此处理，前端也不会为它们生成 srcset）
  if (!src.startsWith('/uploads/') || src.includes('\0') || src.includes('..') || src.includes('\\')) return bad('bad request');
  const rel = src.slice('/uploads/'.length);
  const root = path.join(process.cwd(), 'public', 'uploads');
  const target = path.resolve(root, rel);
  if (!rel || !target.startsWith(root + path.sep)) return bad('bad request');
  const ext = (target.split('.').pop() || '').toLowerCase();
  const type = TYPES[ext];
  if (!type) return bad('unsupported');
  const st = await stat(target).catch(() => null);
  if (!st || !st.isFile()) return bad('not found', 404);

  try {
    const width = snap(sp.get('w')) ?? 480;
    const h = snap(sp.get('h'));
    const fitRaw = sp.get('fit') || '';
    const fit = h ? (FITS.has(fitRaw) ? fitRaw : 'cover') : 'inside';
    // 缓存键涵盖文件指纹：同名文件被替换后会重新生成缩略图
    const key = createHash('sha1').update(`${rel}|${st.size}|${Math.round(st.mtimeMs)}|${width}|${h ?? 0}|${fit}`).digest('hex').slice(0, 24);
    const cacheFile = path.join(CACHE_DIR, `${key}.webp`);
    const cached = await readFile(cacheFile).catch(() => null);
    if (cached) return new Response(new Uint8Array(cached), { headers: { 'Content-Type': 'image/webp', 'Cache-Control': IMMUTABLE } });

    const base = sharp(target, { failOn: 'none', animated: false })
      .rotate()
      .resize({ width, height: h ?? undefined, fit: fit as 'cover' | 'inside' | 'contain', position: 'centre', withoutEnlargement: true, kernel: 'lanczos3' });
    let out: Buffer;
    if (ext === 'png') {
      out = await base.clone().webp({ lossless: true, effort: 4 }).toBuffer();
      if (out.length > LOSSLESS_LIMIT) out = await base.clone().webp({ quality: 90, effort: 4 }).toBuffer();
    } else {
      out = await base.clone().webp({ quality: 88, effort: 4 }).toBuffer();
    }
    await mkdir(CACHE_DIR, { recursive: true }).then(() => writeFile(cacheFile, out)).catch(() => undefined);
    return new Response(new Uint8Array(out), { headers: { 'Content-Type': 'image/webp', 'Cache-Control': IMMUTABLE } });
  } catch (error) {
    console.warn('[thumb] fallback to original:', error instanceof Error ? error.message : error);
    const buf = await readFile(target).catch(() => null);
    if (!buf) return bad('not found', 404);
    return new Response(new Uint8Array(buf), { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=86400' } });
  }
}