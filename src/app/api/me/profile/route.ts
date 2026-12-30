import { auditWrite } from '@/lib/audit';
import { cacheBump } from '@/lib/cache';
import { consumeCode } from '@/lib/accounts';
import { withTransaction } from '@/lib/db';
import type { NextRequest } from 'next/server';
import { execute, one } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';
import { publicUser } from '@/lib/serialize';
import { plain, safeUrl } from '@/lib/sanitize';
import { getSettings, parseProfileCovers } from '@/lib/settings';
import { qqAvatarFromEmail } from '@/lib/qq-avatar';
import { getCreatorState } from '@/lib/creator';

/* 主页背景口径：cover 字段存图片 URL；纯色以「#RRGGBB」形式复用同一字段（免加列）。
   普通用户仅允许 3 个平台默认封面或纯色；创作者可任意站内/外链图片（上传/云盘） */
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
async function resolveCover(viewer: { id: number; adminPending?: boolean }, raw: unknown): Promise<string | null> {
  const value = String(raw ?? '').trim();
  if (!value) return null;
  if (COLOR_RE.test(value)) return value;
  const url = safeUrl(value);
  if (!url) throw new ApiError(400, '封面地址无效', 'bad_cover');
  // 创作者判定统一走 getCreatorState（role 为创作者/管理，或认证通过 + 实名通过），不再单独看认证申请
  const creator = (await getCreatorState(viewer.id, !viewer.adminPending)).isCreator;
  if (!creator) {
    const allowed = parseProfileCovers((await getSettings()).profile_default_covers);
    if (!allowed.includes(url)) throw new ApiError(403, '普通用户仅可使用平台默认封面或自定义纯色', 'cover_forbidden');
  }
  return url;
}

export async function PATCH(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, '资料格式错误', 'bad_request');
    const existing = await one<any>('SELECT * FROM users WHERE id=? LIMIT 1', [viewer.id]);
    if (!existing) throw new ApiError(404, '账号不存在', 'not_found');
    const has = (key: string) => Object.prototype.hasOwnProperty.call(body, key);
    const currentEmail = String(existing.email || '').trim().toLowerCase();
    let codeId: number | undefined;
    let email: string | null = currentEmail || null;
    if (has('email')) {
      const nextEmail = body.email ? plain(body.email).trim().toLowerCase() : '';
      if (nextEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) throw new ApiError(400, '邮箱格式不正确', 'bad_request');
      if (nextEmail !== currentEmail) {
        // 旧 V-13：改邮箱必须证明对新邮箱的控制权（/api/me/email/code 下发验证码），禁止直接无验证替换/解绑
        if (!nextEmail) throw new ApiError(400, '修改或解绑邮箱需先验证新邮箱', 'bad_request');
        const code = String(body.emailCode || '').trim();
        if (!code) throw new ApiError(400, '请输入新邮箱收到的验证码', 'email_code_required');
        const record = await one<any>("SELECT * FROM email_codes WHERE email=? AND purpose='change_email' AND used=0 AND expires_at > NOW() ORDER BY id DESC LIMIT 1", [nextEmail]);
        if (!record || (record.attempts ?? 0) >= 5) throw new ApiError(400, '邮箱验证码不正确或已过期', 'bad_request');
        if (String(record.code) !== code) {
          await execute('UPDATE email_codes SET attempts=attempts+1 WHERE id=?', [record.id]);
          throw new ApiError(400, '邮箱验证码不正确或已过期', 'bad_request');
        }
        const taken = await one('SELECT id FROM users WHERE LOWER(email)=? AND id<>? LIMIT 1', [nextEmail, viewer.id]);
        if (taken) throw new ApiError(409, '该邮箱已被其他账号使用', 'conflict');
        codeId = record.id;
        email = nextEmail;
      }
    }
    // 单字段补丁（如通知开关）未带的字段沿用原值，避免误清空资料 / 头像 / 背景
    const cover = has('cover') ? await resolveCover(viewer, body.cover) : (existing.cover ?? null);
    // 绑定 QQ 邮箱后可直接推导 QQ 头像；已有 QQ 头像（QQ 互联资料）优先保留
    const nextQqAvatar = existing.qq_avatar || qqAvatarFromEmail(email);

    let avatar: string | null = existing.avatar || null;
    let avatarSource: string | null = existing.avatar_source || null;
    if (has('avatar') || has('avatar_source')) {
      const sourceInput = typeof body.avatar_source === 'string' && ['qq', 'custom', 'default'].includes(body.avatar_source)
        ? body.avatar_source
        : null;
      const inputAvatar = has('avatar') ? safeUrl(body.avatar) : null;
      const qqAvatar = nextQqAvatar;
      if (sourceInput === 'qq') {
        if (!qqAvatar) throw new ApiError(400, '未找到可用的 QQ 头像', 'bad_avatar');
        avatar = qqAvatar;
        avatarSource = 'qq';
      } else if (sourceInput === 'default') {
        avatar = null;
        avatarSource = 'default';
      } else if (sourceInput === 'custom') {
        if (!inputAvatar && !existing.avatar) throw new ApiError(400, '请先选择头像图片', 'bad_avatar');
        avatar = inputAvatar || existing.avatar || null;
        avatarSource = 'custom';
      } else {
        avatar = inputAvatar;
        if (!avatar) avatarSource = existing.avatar ? 'default' : (existing.avatar_source || null);
        else if (qqAvatar && avatar === qqAvatar) avatarSource = 'qq';
        else avatarSource = 'custom';
      }
    }

    // 绑定 QQ 邮箱后：没有头像且未明确选择默认/自定义头像时，默认使用对应的 QQ 头像
    if (!has('avatar') && !has('avatar_source') && !avatar && nextQqAvatar && avatarSource !== 'default' && avatarSource !== 'custom') {
      avatar = nextQqAvatar;
      avatarSource = 'qq';
    }

    const nickname = has('nickname') ? plain(body.nickname || existing.nickname).slice(0, 30) : existing.nickname;
    const bio = has('bio') ? plain(body.bio || '').slice(0, 255) : (existing.bio ?? null);
    const gender = has('gender') ? Number(body.gender || 0) : (existing.gender ?? 0);
    const birthday = has('birthday') ? (body.birthday || null) : (existing.birthday || null);
    const userTags = has('user_tags') ? (plain(body.user_tags || '') || null) : (existing.user_tags || null);
    const flag = (key: string, fallback = 0) => {
      if (!has(key)) return existing[key] ?? fallback;
      return body[key] === false || body[key] === 0 || body[key] === '0' ? 0 : 1;
    };
    // 仅从服务器定义的字段中组装补丁，避免并发修改其他分组时写回旧值。
    const fields: Record<string, string | number | null> = {};
    for (const [key, value] of Object.entries({ nickname, bio, gender, birthday, cover, user_tags: userTags })) {
      if (has(key)) fields[key] = value;
    }
    for (const key of ['hide_likes', 'hide_following', 'hide_followers', 'hide_status', 'hide_favorites',
      'limit_stranger_dm', 'notify_message', 'notify_like', 'notify_comment', 'notify_system', 'notify_dnd']) {
      if (has(key)) fields[key] = flag(key);
    }
    if (codeId) Object.assign(fields, { email, qq_avatar: nextQqAvatar });
    if (has('avatar') || has('avatar_source') || (codeId && avatar !== existing.avatar)) {
      Object.assign(fields, { avatar, avatar_source: avatarSource });
    }
    if (Object.keys(fields).length) await withTransaction(async conn => {
      if (codeId) await consumeCode(conn, codeId);
      const assignments = Object.keys(fields).map(key => key + '=?').join(', ');
      await conn.execute('UPDATE users SET ' + assignments + ' WHERE id=?', [...Object.values(fields), viewer.id]);
    });
    await cacheBump('home');
    await auditWrite(request,viewer.id,'profile.update','user',viewer.id);
    return ok(publicUser(await one('SELECT u.*, (SELECT COUNT(*) FROM cert_applications WHERE user_id=u.id AND status=\'approved\') > 0 certified FROM users u WHERE u.id=?', [viewer.id]), true), '保存成功');
  } catch (error) { return fail(error); }
}