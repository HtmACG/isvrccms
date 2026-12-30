import { cacheWrap } from '@/lib/cache';
import { visibilityWhere } from '@/lib/content';
import { query } from '@/lib/db';
import { fail, ok } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** 活跃创作者榜：近 30 天发布帖子数排行；窗口内无数据时回退为累计发帖榜 */
async function ranking() {
  const base = `SELECT u.id, u.fur_id, u.nickname, u.avatar, u.role, COUNT(c.id) post_count
     FROM contents c JOIN users u ON u.id=c.user_id
     WHERE c.type='post' AND c.status='published' AND c.deleted_at IS NULL AND u.status=1 AND ${visibilityWhere(null).sql}`;
  const recent = await query<any>(
    `${base} AND c.published_at >= DATE_SUB(NOW(), INTERVAL 30 DAY) GROUP BY u.id, u.fur_id, u.nickname, u.avatar, u.role ORDER BY post_count DESC, u.id ASC LIMIT 5`,
  );
  if (recent.length) return { window: '30d', items: recent };
  const all = await query<any>(`${base} GROUP BY u.id, u.fur_id, u.nickname, u.avatar, u.role ORDER BY post_count DESC, u.id ASC LIMIT 5`);
  return { window: 'all', items: all };
}

export async function GET() {
  try {
    return ok(await cacheWrap('creators:active', 45, ranking, ['content','home']));
  } catch (error) { return fail(error); }
}