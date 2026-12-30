import { cacheBump } from '@/lib/cache';
import { uploadExtension } from '@/lib/upload-files';
import type { NextRequest } from 'next/server';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp, { type Metadata } from 'sharp';
import { storeMedia } from '@/lib/media';
import { getSettings, numeric } from '@/lib/settings';
import { one } from '@/lib/db';
import { currentUser, fail, ok, ApiError, clientIp } from '@/lib/http';
import { rateLimit } from '@/lib/rate';

export const runtime = 'nodejs';

/** 头像专用上传：前端已裁切为正方形（默认 512×512），这里只做安全校验并无损转存 PNG。
 *  刻意绕开 /api/upload 的二次压缩（image_compress_level）与水印：头像尺寸小，
 *  再压一次 JPEG 会带来振铃/糊边；无损 PNG 可保留原图清晰边缘与透明通道。 */
const AVATAR_MAX = 2 * 1024 * 1024;
const AVATAR_MIN = 64;
const AVATAR_MAX_SIDE = 1024;

export async function POST(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    if (!(await rateLimit(`avatar:${viewer.id}`, 30, 3600 * 1000))) throw new ApiError(429, '上传过于频繁，请稍后再试', 'too_many_requests');
    const ct = request.headers.get('content-type') || '';
    if (!ct.includes('multipart/form-data')) throw new ApiError(400, '请选择图片', 'bad_request');
    if (Number(request.headers.get('content-length')) > AVATAR_MAX + 65536) throw new ApiError(413,'请求过大');
    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File)) throw new ApiError(400, '请选择图片', 'bad_request');
    if (file.size <= 0) throw new ApiError(400, '图片为空', 'bad_request');
    if (file.size > AVATAR_MAX) throw new ApiError(400, '头像图片不能超过 2MB', 'bad_request');
    const input = Buffer.from(await file.arrayBuffer());
    let meta: Metadata;
    try {
      meta = await sharp(input, { limitInputPixels: AVATAR_MAX_SIDE * AVATAR_MAX_SIDE * 4 }).metadata();
    } catch {
      throw new ApiError(400, '图片无法解析，请重新选择', 'bad_request');
    }
    const fmt = String(meta.format || '');
    if (!['png', 'jpeg', 'webp'].includes(fmt) || uploadExtension(file).replace(/^jpg$/, 'jpeg') !== fmt) throw new ApiError(400, '头像仅支持裁剪后的 PNG / JPG / WEBP 图片', 'bad_request');
    const w = Number(meta.width || 0);
    const h = Number(meta.height || 0);
    if (!w || !h || w !== h) throw new ApiError(400, '头像必须为正方形，请重新裁切', 'bad_request');
    if (w < AVATAR_MIN || w > AVATAR_MAX_SIDE) throw new ApiError(400, `头像尺寸需在 ${AVATAR_MIN}~${AVATAR_MAX_SIDE}px 之间`, 'bad_request');
    // 无损转存 PNG（同时剥离 EXIF 等元信息）；透明底保持透明，不做白底填充
    let output: Buffer;
    try {
      output = await sharp(input).rotate().png({ compressionLevel: 9 }).toBuffer();
    } catch {
      throw new ApiError(400, '图片处理失败，请重新裁切后重试', 'bad_request');
    }
    const outMeta = await sharp(output).metadata();
    const width = outMeta.width || w;
    const height = outMeta.height || h;
    const now = new Date();
    const folder = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}`;
    const root = path.join(process.cwd(), 'storage', 'uploads');
    const dir = path.join(root, folder);
    await mkdir(dir, { recursive: true });
    const target = path.resolve(dir, `${randomUUID()}.png`);
    if (!target.startsWith(root + path.sep)) throw new ApiError(400, '非法文件名', 'bad_request');
    const url = '/uploads/' + folder + '/' + path.basename(target);
    const personal = await one<any>('SELECT cloud_quota_mb FROM users WHERE id=?',[viewer.id]);
    const quota = Number(personal?.cloud_quota_mb ?? numeric((await getSettings()).upload_user_quota_mb,5120)) * 1048576;
    const result = await storeMedia(viewer.id,quota,file.size,output,async () => ({url,driver:'local',file:target}),
      {name:'avatar.png',kind:'image',width,height,duration:null,ip:clientIp(request)});
    await cacheBump('home');
    return ok({ id: result?.insertId ?? null, url, name: 'avatar.png', kind: 'image', storage: 'local', size: output.length, width, height }, '上传成功', 201);
  } catch (error) { return fail(error); }
}