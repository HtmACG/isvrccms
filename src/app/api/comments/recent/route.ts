import type { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { fail, ok, publicCacheHeaders } from '@/lib/http';
import { publicUser } from '@/lib/serialize';
import { cacheWrap } from '@/lib/cache';
import { visibilityWhere } from '@/lib/content';

export const dynamic = 'force-dynamic';

/* 最近评论小工具数据源：全站最新可见评论 + 作者 + 来源内容 */
export async function GET(request: NextRequest) {
  try {
    const limit = Math.min(12, Math.max(1, Number(new URL(request.url).searchParams.get('limit') || 8)));
    const vis = visibilityWhere(null, false, 'ct');
    const items = await cacheWrap(`comments:recent:${limit}`, 20, async () => {
      const rows = await query<any>(
        `SELECT c.id, c.content, c.created_at, c.content_id,
                u.id a_id, u.username a_username, u.nickname a_nickname, u.avatar a_avatar,
                ct.title content_title, ct.type content_type, ct.slug content_slug
         FROM comments c
         JOIN users u ON u.id=c.user_id
         JOIN contents ct ON ct.id=c.content_id
         WHERE c.status='visible' AND ct.status='published' AND ct.deleted_at IS NULL AND ${vis.sql}
         ORDER BY c.created_at DESC LIMIT ?`,
        [...vis.params, limit],
      );
      return rows.map((r) => ({
        id: r.id,
        content: r.content,
        created_at: r.created_at,
        content_id: r.content_id,
        content_title: r.content_title,
        content_type: r.content_type,
        content_slug: r.content_slug,
        author: publicUser({ id: r.a_id, username: r.a_username, nickname: r.a_nickname, avatar: r.a_avatar }),
      }));
    }, ['content']);
    return ok(items, 'ok', 200, await publicCacheHeaders());
  } catch (error) { return fail(error); }
}