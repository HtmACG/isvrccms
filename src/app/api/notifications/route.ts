import type { NextRequest } from 'next/server';
import { query, execute } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';
import { publicUser } from '@/lib/serialize';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const url = new URL(request.url);
    // 分组过滤（旧版 notification-categories 口径）：categories=like,comment,reply 逗号分隔；空=全部
    const cats = String(url.searchParams.get('categories') || '').split(',').map((s) => s.trim()).filter(Boolean);
    const catSql = cats.length ? `AND n.category IN (${cats.map(() => '?').join(',')})` : '';
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || 50)));
    const rows = await query<any>(
      `SELECT n.*, u.id a_id, u.username a_username, u.nickname a_nickname, u.avatar a_avatar, c.cover n_cover
       FROM notifications n LEFT JOIN users u ON u.id=n.actor_id
       LEFT JOIN contents c ON n.target_type='content' AND n.target_id=c.id
       WHERE n.user_id=? ${catSql} ${url.searchParams.get('unread') === '1' ? 'AND n.is_read=0' : ''}
       ORDER BY n.created_at DESC LIMIT ${limit}`,
      [viewer.id, ...cats],
    );
    const items = rows.map((row) => ({ ...row, actor: row.a_id ? publicUser({ id: row.a_id, username: row.a_username, nickname: row.a_nickname, avatar: row.a_avatar }) : null }));
    const unread = await query<{ c: number }>('SELECT COUNT(*) c FROM notifications WHERE user_id=? AND is_read=0', [viewer.id]);
    return ok({ items, unread: unread[0]?.c || 0 });
  } catch (error) { return fail(error); }
}