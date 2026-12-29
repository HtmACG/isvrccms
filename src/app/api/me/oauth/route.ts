import type { NextRequest } from 'next/server';
import { one } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';
import { getSettings } from '@/lib/settings';
import { qqAvatarFromEmail } from '@/lib/qq-avatar';

export const dynamic = 'force-dynamic';

/** 当前用户的第三方账号绑定状态与可用 QQ 头像（供基本资料/账户设置使用） */
export async function GET(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const [settings, link, row] = await Promise.all([
      getSettings(),
      one<{ id: number }>("SELECT id FROM user_oauth WHERE user_id=? AND provider='qq' LIMIT 1", [viewer.id]),
      one<{ email: string | null; qq_avatar: string | null }>('SELECT email, qq_avatar FROM users WHERE id=? LIMIT 1', [viewer.id]),
    ]);
    const configured = Boolean(String(settings.oauth_qq_appid || '').trim() && String(settings.oauth_qq_appkey || '').trim());
    return ok({
      provider: 'qq',
      configured,
      bound: Boolean(link),
      qqAvatar: row?.qq_avatar || qqAvatarFromEmail(row?.email) || null,
    });
  } catch (error) { return fail(error); }
}