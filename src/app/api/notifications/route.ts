import { noticeContent, noticeForReader } from '@/lib/notice-content';
import type { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';
import { publicUser } from '@/lib/serialize';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const params = new URL(request.url).searchParams;
    const counts = await query<{ category: string; count: number }>(
      'SELECT category, COUNT(*) AS count FROM notifications WHERE user_id=? AND is_read=0 GROUP BY category',
      [viewer.id],
    );
    const unread = counts.reduce((sum, row) => sum + Number(row.count), 0);
    const byCategory = Object.fromEntries(counts.map(row => [row.category, Number(row.count)]));
    if (params.get('summary') === '1') return ok({ unread, byCategory });

    const cats = (params.get('categories') || '').split(',').map(s => s.trim()).filter(Boolean);
    const catSql = cats.length ? `AND n.category IN (${cats.map(() => '?').join(',')})` : '';
    const limit = Math.min(100, Math.max(1, Math.trunc(Number(params.get('limit') || 50)) || 50));
    // 同秒通知按 id 排序。翻页不依赖上一页最后一条记录仍然存在。
    const cursor = params.get('before');
    const match = cursor?.match(/^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\|([1-9]\d{0,19})$/);
    if (cursor && !match) throw new ApiError(400, '分页参数无效', 'bad_request');
    const source = noticeContent(viewer.id);
    const rows = await query<any>(
      `SELECT n.*, u.id a_id, u.username a_username, u.nickname a_nickname, u.avatar a_avatar, c.cover n_cover,
          c.id source_id, c.type source_type, c.slug source_slug
       FROM notifications n LEFT JOIN users u ON u.id=n.actor_id
       ${source.join}
       WHERE n.user_id=? ${catSql} ${params.get('unread') === '1' ? 'AND n.is_read=0' : ''}
       ${match ? 'AND (n.created_at < ? OR (n.created_at = ? AND n.id < ?))' : ''}
       ORDER BY n.created_at DESC, n.id DESC LIMIT ?`,
      [...source.params, viewer.id, ...cats, ...(match ? [match[1], match[1], match[2]] : []), limit + 1],
    );
    const next = rows.length > limit ? rows[limit - 1].created_at + '|' + rows[limit - 1].id : null;
    const items = rows.slice(0, limit).map(row => ({
      ...noticeForReader(row),
      actor: row.a_id ? publicUser({ id: row.a_id, username: row.a_username, nickname: row.a_nickname, avatar: row.a_avatar }) : null,
    }));
    return ok({ items, next, unread, byCategory });
  } catch (error) { return fail(error); }
}
