import type { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { fail, ok, publicCacheHeaders } from '@/lib/http';
import { cacheWrap } from '@/lib/cache';

export const dynamic = 'force-dynamic';

/** 侧栏「实时动态」小工具：喜欢 / 评论 / 关注 / 发布 四类行为合并时间线 */
export async function GET(request: NextRequest) {
  try {
    void request;
    // 四表 UNION 的重查询：缓存 20s，内容有变动时由 cacheBump('content') 提前失效
    const items = await cacheWrap('activities:timeline', 20, async () => {
      const rows = await query<any>(
        `SELECT * FROM (
           SELECT 'comment' AS type, c.created_at AS at, c.user_id AS uid, c.content_id AS post_id, ct.title AS target_name
             FROM comments c JOIN contents ct ON ct.id=c.content_id WHERE c.status='visible' AND ct.deleted_at IS NULL AND ct.status='published' AND (ct.visibility IS NULL OR ct.visibility='' OR ct.visibility='public')
           UNION ALL
           SELECT 'like', l.created_at, l.user_id, l.target_id, ct.title
             FROM likes l JOIN contents ct ON ct.id=l.target_id WHERE l.target_type='content' AND ct.deleted_at IS NULL AND ct.status='published' AND (ct.visibility IS NULL OR ct.visibility='' OR ct.visibility='public')
           UNION ALL
           SELECT 'follow', f.created_at, f.follower_id, NULL, u.nickname
             FROM follows f JOIN users u ON u.id=f.target_id WHERE f.target_type='user'
           UNION ALL
           SELECT 'post', c.created_at, c.user_id, c.id, c.title
             FROM contents c WHERE c.status='published' AND c.deleted_at IS NULL AND (c.visibility IS NULL OR c.visibility='' OR c.visibility='public')
         ) x ORDER BY at DESC LIMIT 8`,
      );
      const ids = [...new Set(rows.map((r) => r.uid).filter(Boolean))];
      const users = ids.length
        ? await query<any>(`SELECT id, fur_id, nickname, avatar FROM users WHERE id IN (${ids.map(() => '?').join(',')})`, ids)
        : [];
      const byId = new Map(users.map((u) => [u.id, u]));
      return rows.map((r) => ({
        type: r.type,
        at: r.at,
        post_id: r.post_id,
        target_name: r.target_name || '',
        actor: byId.get(r.uid) || null,
      }));
    }, ['content']);
    return ok(items, 'ok', 200, await publicCacheHeaders());
  } catch (error) { return fail(error); }
}