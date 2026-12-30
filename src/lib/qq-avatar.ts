import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { execute } from './db';
import { assertPublicUrl } from './safe-url';

/**
 * QQ 头像相关工具：
 * - QQ 邮箱（纯数字 QQ 号 @qq.com）可直接推导 QQ 头像；
 * - QQ 互联授权资料中的 figureurl 会尝试本地化保存，失败时退回经过公网校验的原地址；
 * - 默认头像只在用户从未主动选择头像（或当前使用 QQ 头像）时应用，不覆盖自定义头像与明确选择的默认头像。
 */
export function qqAvatarFromEmail(email?: string | null): string | null {
  const m = /^([1-9]\d{4,11})@qq\.com$/i.exec(String(email || '').trim());
  if (!m) return null;
  return `https://q.qlogo.cn/headimg_dl?dst_uin=${m[1]}&spec=640`;
}

/** 把 QQ 资料头像下载到站内 uploads/avatars；下载失败但 URL 为合法公网地址时保留原 URL */
export async function resolveQqAvatar(uid: string, rawUrl: string | null | undefined): Promise<string | null> {
  const url = String(rawUrl || '').trim();
  if (!url) return null;
  try {
    await assertPublicUrl(url);
  } catch {
    return null;
  }
  try {
    const r = await fetch(url, { redirect: 'error', headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return url;
    if (!r.body || !/^image\/(jpeg|png|webp|gif)(;|$)/i.test(r.headers.get('content-type') || '')) return url;
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = r.body.getReader();
    while (true) {
      const { done, value: chunk } = await reader.read();
      if (done) break;
      size += chunk.length;
      if (size > 5 * 1024 * 1024) { await reader.cancel(); return url; }
      chunks.push(chunk);
    }
    const image = sharp(Buffer.concat(chunks), { limitInputPixels: 16_000_000 });
    if (!['jpeg','png','webp','gif'].includes((await image.metadata()).format || '')) return url;
    const buf = await image.rotate().resize(640,640,{fit:'inside',withoutEnlargement:true}).webp().toBuffer();
    const ext = 'webp';
    const dir = path.resolve('storage/uploads/avatars');
    await mkdir(dir, { recursive: true });
    const file = `oauth-qq-${uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 24)}.${ext}`;
    await writeFile(path.join(dir, file), buf);
    return `/uploads/avatars/${file}`;
  } catch {
    return url;
  }
}

/** 老用户/QQ 邮箱注册用户：没有头像且从未明确关闭 QQ 头像时，自动补上 QQ 头像 */
export async function ensureQqEmailAvatar<T extends Record<string, any>>(user: T): Promise<T> {
  if (!user) return user;
  const row = user as Record<string, any>;
  if (row.avatar) return user;
  if (row.avatar_source === 'default' || row.avatar_source === 'custom') return user;
  const qqAvatar = row.qq_avatar || qqAvatarFromEmail(row.email);
  if (!qqAvatar) return user;
  await execute(
    "UPDATE users SET avatar=?, qq_avatar=COALESCE(qq_avatar, ?), avatar_source='qq' WHERE id=? AND (avatar IS NULL OR avatar='')",
    [qqAvatar, qqAvatar, row.id],
  );
  row.avatar = qqAvatar;
  row.qq_avatar = qqAvatar;
  row.avatar_source = 'qq';
  return user;
}

/**
 * 把最新 QQ 头像同步到用户：
 * 仅当用户没有头像、当前头像来源是 QQ，或仍在使用旧 QQ 头像时才替换 avatar；自定义头像/明确默认头像保持不变。
 * 始终更新 qq_avatar，供之后在基本资料头像设置中手动切回 QQ 头像。
 */
export async function syncQqAvatarForUser(
  user: Record<string, any>,
  qqAvatar: string | null,
): Promise<void> {
  if (!qqAvatar) return;
  const oldQq = user.qq_avatar || qqAvatarFromEmail(user.email);
  const source = user.avatar_source || null;
  const followsQq = source !== 'default' && source !== 'custom' && (
    !user.avatar || source === 'qq' || Boolean(oldQq && user.avatar === oldQq)
  );
  if (followsQq) {
    await execute('UPDATE users SET avatar=?, qq_avatar=?, avatar_source=? WHERE id=?', [qqAvatar, qqAvatar, 'qq', user.id]);
    user.avatar = qqAvatar;
    user.qq_avatar = qqAvatar;
    user.avatar_source = 'qq';
  } else {
    await execute('UPDATE users SET qq_avatar=? WHERE id=?', [qqAvatar, user.id]);
    user.qq_avatar = qqAvatar;
  }
}