/* 上传图片处理：按后台「上传存储」配置压缩与加水印（sharp，Next 已内置该依赖）
   gif 保留动画不处理；处理失败时回退原图，不影响上传主流程。
   画质原则：PNG 永远无损重编码（绝不传 quality —— sharp 的 png({ quality }) 会把图片量化成调色板，
   实测会把几千种颜色压到几十种，线稿 / 抗锯齿边缘出现明显抖动与锯齿）；JPEG / WebP 用较高的质量档位。 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { text, truthy, type RawSettings } from './settings';
import { assertPublicUrl } from './safe-url';

const QUALITY: Record<string, number> = { low: 90, medium: 84, high: 76 };
const GRAVITY: Record<string, string> = {
  'top-left': 'northwest', 'top-right': 'northeast', 'bottom-left': 'southwest', 'bottom-right': 'southeast', center: 'center',
};
const escXml = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

async function loadWatermarkImage(s: RawSettings): Promise<Buffer | null> {
  const src = text(s.watermark_image).trim();
  if (!src) return null;
  try {
    if (src.startsWith('/') && !src.startsWith('//')) {
      const root = path.join(process.cwd(), 'public');
      const p = path.resolve(root, `.${src}`);
      if (!p.startsWith(root + path.sep)) return null;
      return await readFile(p);
    }
    if (/^https?:\/\//.test(src)) {
      await assertPublicUrl(src); // SSRF 防护：水印外链禁止指向内网，失败则跳过水印
      const res = await fetch(src, { signal: AbortSignal.timeout(10_000) });
      return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
    }
  } catch { /* 水印素材不可用时跳过 */ }
  return null;
}

async function addWatermark(s: RawSettings, buf: Buffer, ext: string): Promise<Buffer> {
  const meta = await sharp(buf).metadata();
  const w = meta.width || 0;
  const h = meta.height || 0;
  if (!w || !h) return buf;
  const gravity = GRAVITY[text(s.watermark_position, 'bottom-right')] || 'southeast';
  let overlay: Buffer;
  if (text(s.watermark_type, 'text') === 'image') {
    const wm = await loadWatermarkImage(s);
    if (!wm) return buf;
    overlay = await sharp(wm)
      .resize({ width: Math.max(24, Math.round(w * 0.15)), withoutEnlargement: true })
      .ensureAlpha()
      .composite([{ input: Buffer.from([255, 255, 255, 160]), raw: { width: 1, height: 1, channels: 4 }, tile: true, blend: 'dest-in' }])
      .png()
      .toBuffer();
  } else {
    const content = escXml(text(s.watermark_text, 'InkCharmSeerPro').slice(0, 40));
    if (!content.trim()) return buf;
    const fontSize = Math.min(48, Math.max(14, Math.round(w * 0.035)));
    const margin = Math.round(fontSize * 0.6);
    const pos = {
      northwest: `x="${margin}" y="${margin + fontSize}" text-anchor="start"`,
      northeast: `x="${w - margin}" y="${margin + fontSize}" text-anchor="end"`,
      southwest: `x="${margin}" y="${h - margin}" text-anchor="start"`,
      southeast: `x="${w - margin}" y="${h - margin}" text-anchor="end"`,
      center: `x="${w / 2}" y="${h / 2}" text-anchor="middle"`,
    }[gravity] || `x="${w - margin}" y="${h - margin}" text-anchor="end"`;
    const svg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg"><text ${pos} font-family="sans-serif" font-size="${fontSize}" fill="#ffffff" fill-opacity="0.65" stroke="#000000" stroke-opacity="0.25" stroke-width="1">${content}</text></svg>`;
    overlay = Buffer.from(svg);
  }
  const pipe = sharp(buf).composite([{ input: overlay, gravity: gravity as any }]);
  if (ext === 'png') return pipe.png().toBuffer();
  if (ext === 'webp') return pipe.webp({ quality: 90 }).toBuffer();
  return pipe.jpeg({ quality: 90 }).toBuffer();
}

/** 压缩 + 水印；返回处理后的 Buffer（失败回退原图） */
export async function processImage(s: RawSettings, input: Buffer, ext: string): Promise<Buffer> {
  try {
    if (ext === 'gif') return input;
    const level = text(s.image_compress_level, 'medium');
    let buf = input;
    if (level !== 'none') {
      const q = QUALITY[level] ?? 84;
      let pipe = sharp(input).rotate();
      if (level === 'high') pipe = pipe.resize({ width: 1920, height: 1920, fit: 'inside', withoutEnlargement: true });
      // PNG：只做无损重编码（zlib 级别 9），不量化调色板、不降色深，保留透明与清晰线稿
      if (ext === 'png') buf = await pipe.png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
      else if (ext === 'webp') buf = await pipe.webp({ quality: q }).toBuffer();
      else buf = await pipe.jpeg({ quality: q, mozjpeg: true }).toBuffer();
    }
    if (truthy(s.watermark_enable, false)) buf = await addWatermark(s, buf, ext);
    return buf;
  } catch (e) {
    console.error('image process failed, fallback to original:', e);
    return input;
  }
}