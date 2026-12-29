import type { NextRequest } from 'next/server';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execute, one } from '@/lib/db';
import { currentUser, fail, ok, ApiError, clientIp } from '@/lib/http';
import { getSettings, truthy, numeric, text } from '@/lib/settings';
import { processImage } from '@/lib/image-process';
import { imagebedTarget, uploadToImagebed } from '@/lib/imagebed';
import { rateLimit } from '@/lib/rate';
import sharp from 'sharp';

export const runtime = 'nodejs';

/** 图片魔数校验：扩展名声称的类型必须与文件头一致 */
function hasImageMagic(buf: Buffer, ext: string): boolean {
  if (buf.length < 12) return false;
  const isJpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isGif = buf.subarray(0, 6).toString('latin1') === 'GIF87a' || buf.subarray(0, 6).toString('latin1') === 'GIF89a';
  const isWebp = buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP';
  if (ext === 'jpg' || ext === 'jpeg') return isJpg;
  if (ext === 'png') return isPng;
  if (ext === 'gif') return isGif;
  if (ext === 'webp') return isWebp;
  return false;
}

/** 音频魔数校验：扩展名声称的音频类型必须与文件头一致，防止伪造 MIME/扩展名绕过 */
function hasAudioMagic(buf: Buffer, ext: string): boolean {
  if (buf.length < 4) return false;
  const head4 = buf.subarray(0, 4).toString('latin1');
  const isMp3 = head4.startsWith('ID3') || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0 && (buf[1] & 0x06) !== 0);
  const isWav = head4 === 'RIFF' && buf.length >= 12 && buf.subarray(8, 12).toString('latin1') === 'WAVE';
  const isOgg = head4 === 'OggS';
  const isM4a = buf.length >= 12 && buf.subarray(4, 8).toString('latin1') === 'ftyp';
  const isAac = (buf[0] === 0xff && (buf[1] & 0xf6) === 0xf0) || head4 === 'ADIF';
  const isEbml = buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  if (ext === 'mp3') return isMp3;
  if (ext === 'wav') return isWav;
  if (ext === 'ogg') return isOgg;
  if (ext === 'm4a') return isM4a;
  if (ext === 'aac') return isAac || isM4a;
  if (ext === 'webm') return isEbml;
  return false;
}

/** 视频魔数校验：MP4/MOV/M4V 需包含 ftyp 容器头，WebM 需为 EBML 头 */
function hasVideoMagic(buf: Buffer, ext: string): boolean {
  if (buf.length < 12) return false;
  const boxType = buf.subarray(4, 8).toString('latin1');
  const isEbml = buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  if (ext === 'mp4' || ext === 'mov' || ext === 'm4v') return boxType === 'ftyp' || boxType === 'moov' || boxType === 'mdat';
  if (ext === 'webm') return isEbml;
  return false;
}

export async function POST(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File)) throw new ApiError(400, '请选择文件', 'bad_request');
    const settings = await getSettings();
    const isVideo = String(file.type).startsWith('video/');
    const isAudio = String(file.type).startsWith('audio/');
    if (isVideo && !truthy(settings.upload_video_enable, true)) throw new ApiError(403, '视频上传未开启', 'forbidden');
    const maxMb = numeric(isVideo ? settings.upload_video_max_size : isAudio ? settings.upload_audio_max_size : settings.upload_image_max_size, isVideo ? 100 : isAudio ? 20 : 10);
    if (file.size > maxMb * 1024 * 1024) throw new ApiError(400, `文件不能超过 ${maxMb}MB`, 'bad_request');
    // 扩展名仅保留字母数字：杜绝 ../ 路径穿越与双扩展名绕过；MIME 由客户端可控，不能作为类型依据
    const ext = (file.name.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const SERVER_IMAGE_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp'];
    const SERVER_VIDEO_EXT = ['mp4', 'webm', 'mov', 'm4v'];
    const SERVER_AUDIO_EXT = ['webm', 'ogg', 'mp3', 'm4a', 'wav', 'aac'];
    const allowedImages = String(settings.upload_image_types || 'jpg,png,gif,webp')
      .split(',').map((x) => x.trim().toLowerCase()).filter((x) => SERVER_IMAGE_EXT.includes(x));
    if (isAudio ? !SERVER_AUDIO_EXT.includes(ext) : isVideo ? !SERVER_VIDEO_EXT.includes(ext) : !allowedImages.includes(ext)) throw new ApiError(400, '不支持的文件类型', 'bad_request');
    // N-02：按用户限次 + 云空间总容量，防单账号刷满磁盘。默认值刻意宽松（60 次/小时、5GB），
    // 正常创作者与私信语音远触不到；后台 upload_user_hourly / upload_user_quota_mb 可调（0=不限制），
    // super/admin 豁免（站点素材维护）。不挂 rate_limit_enable 总开关——磁盘保护默认生效。
    if (viewer.role !== 'super' && viewer.role !== 'admin') {
      const hourly = numeric(settings.upload_user_hourly, 60);
      if (hourly > 0 && !(await rateLimit(`upload:${viewer.id}`, Math.max(1, hourly), 3600))) {
        throw new ApiError(429, '上传过于频繁，请稍后再试', 'too_many_requests');
      }
      // 个人配额优先（创作者认证+实名后赠 10G），否则跟随全站默认
      const personal = await one<{ cloud_quota_mb: number | null }>('SELECT cloud_quota_mb FROM users WHERE id=? LIMIT 1', [viewer.id]);
      const quotaMb = personal?.cloud_quota_mb != null ? Number(personal.cloud_quota_mb) : numeric(settings.upload_user_quota_mb, 5120);
      if (quotaMb > 0) {
        // 音频 / 视频 / 图片统一落 media_files 并计入个人云空间配额，避免音频绕过配额刷满磁盘
        const used = await one<{ s: number | string }>('SELECT COALESCE(SUM(size),0) s FROM media_files WHERE user_id=?', [viewer.id]);
        if (Number(used?.s || 0) + file.size > quotaMb * 1024 * 1024) {
          throw new ApiError(403, `云空间容量已达上限（${quotaMb}MB），请到素材库清理后再传`, 'forbidden');
        }
      }
    }
    const now = new Date();
    const yyyy = String(now.getFullYear());
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    // 目录规则：按年月 / 按日期
    const folder = text(settings.upload_date_folders, 'month') === 'day' ? `${yyyy}/${mm}/${dd}` : `${yyyy}/${mm}`;
    const name = `${randomUUID()}.${ext || 'bin'}`;
    let buffer: Buffer = Buffer.from(await file.arrayBuffer());
    // 图片真实内容校验：魔数 + sharp 解码双保险。伪造 MIME / 双扩展名（shell.php.png）/ 空文件 /
    // 非图片内容一律拒绝，不再「解码失败原样落盘」
    if (!isVideo && !isAudio) {
      const magicOk = hasImageMagic(buffer, ext);
      let decoded = false;
      try { const m = await sharp(buffer).metadata(); decoded = !!(m.width && m.height); } catch { /* 解码失败即拒 */ }
      if (!magicOk || !decoded) throw new ApiError(400, '文件不是有效的图片，已拒绝上传', 'bad_request');
    }
    // 音视频真实内容校验：魔数必须与扩展名一致，伪造 MIME / 改扩展名 / 文本文件一律拒绝
    if (isAudio) {
      if (!hasAudioMagic(buffer, ext)) throw new ApiError(400, '文件不是有效的音频，已拒绝上传', 'bad_request');
      const reportedDuration = Number(form.get('duration'));
      const maxDuration = numeric(settings.upload_audio_max_duration, 600);
      if (maxDuration > 0 && Number.isFinite(reportedDuration) && reportedDuration > maxDuration) {
        throw new ApiError(400, `音频时长不能超过 ${maxDuration} 秒`, 'bad_request');
      }
    }
    if (isVideo && !hasVideoMagic(buffer, ext)) throw new ApiError(400, '文件不是有效的视频，已拒绝上传', 'bad_request');
    // 图片压缩 / 水印（gif 保留动画不处理；音视频原样保存）
    if (!isVideo && !isAudio) buffer = await processImage(settings, buffer, ext);
    // 图床优先：启用且默认走图床（或 storage=bed 强制）时上传 Lsky；失败回退本地保证不中断
    let url = '';
    let driver = 'local';
    const force = form.get('storage');
    if (!isVideo && !isAudio && (await imagebedTarget(typeof force === 'string' ? force : null))) {
      try {
        const bed = await uploadToImagebed(buffer, file.name, file.type);
        url = bed.url;
        driver = 'lsky';
      } catch (e) {
        console.warn('[upload] 图床上传失败，回退本地:', e instanceof Error ? e.message : e);
      }
    }
    if (!url) {
      const root = path.join(process.cwd(), 'public', 'uploads');
      const dir = path.join(root, folder);
      await mkdir(dir, { recursive: true });
      const target = path.resolve(dir, name);
      if (!target.startsWith(root + path.sep)) throw new ApiError(400, '非法文件名', 'bad_request');
      await writeFile(target, buffer);
      url = `/uploads/${folder}/${name}`;
    }
    // 媒体元信息：图片 sharp 读宽高；音视频由客户端探测后随表单上报（码率由 size/duration 推算）
    let width: number | null = null, height: number | null = null, duration: number | null = null;
    if (isVideo || isAudio) {
      const w = Number(form.get('width')), h = Number(form.get('height')), d = Number(form.get('duration'));
      width = Number.isFinite(w) && w > 0 ? Math.round(w) : null;
      height = Number.isFinite(h) && h > 0 ? Math.round(h) : null;
      duration = Number.isFinite(d) && d > 0 ? d : null;
    } else {
      try { const m = await sharp(buffer).metadata(); width = m.width || null; height = m.height || null; } catch { /* 元信息失败不阻断上传 */ }
    }
    const kind = isAudio ? 'audio' : isVideo ? 'video' : 'image';
    // 图片 / 视频 / 音频统一入库 media_files（音频纳入配额统计与后台媒体管理）
    const result = await execute('INSERT INTO media_files (url,name,kind,size,width,height,duration,storage_driver,user_id,ip) VALUES (?,?,?,?,?,?,?,?,?,?)', [url, file.name, kind, buffer.length, width, height, duration, driver, viewer.id, clientIp(request)]);
    return ok({ id: result.insertId, url, name: file.name, kind, storage: driver, size: buffer.length, width, height, duration }, '上传成功', 201);
  } catch (error) { return fail(error); }
}