import type { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { fail, ok } from '@/lib/http';

export const dynamic = 'force-dynamic';

/**
 * 侧栏「活跃用户」小工具数据源：
 * 按 users.last_active_at 倒序返回最近活跃的启用账号；从未活跃过的账号按注册时间兜底，保证新站也有内容可展示。
 */
export async function GET(request: NextRequest) {
  try {
    const raw = Number(new URL(request.url).searchParams.get('limit') || 8);
    const limit = Math.min(20, Math.max(1, Number.isFinite(raw) ? Math.round(raw) : 8));
    const rows = await query<any>(
      `SELECT u.id, u.fur_id, u.username, u.nickname, u.avatar, u.bio, u.role, u.created_at, u.last_active_at,
              EXISTS(SELECT 1 FROM cert_applications ca WHERE ca.user_id=u.id AND ca.status='approved') certified
       FROM users u
       WHERE u.status=1
       ORDER BY (u.last_active_at IS NULL), u.last_active_at DESC, u.created_at DESC, u.id DESC
       LIMIT ?`,
      [limit],
    );
    return ok({
      items: rows.map((u) => ({
        id: u.id,
        fur_id: u.fur_id,
        username: u.username,
        nickname: u.nickname,
        avatar: u.avatar || null,
        bio: u.bio || null,
        role: u.role,
        certified: Boolean(u.certified),
        created_at: u.created_at,
        last_active_at: u.last_active_at || null,
      })),
    });
  } catch (error) { return fail(error); }
}