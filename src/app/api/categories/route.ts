import { visibilityWhere } from '@/lib/content';
import type { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { currentUser, ok, fail } from '@/lib/http';
import { mapCategory } from '@/lib/serialize';
import { cacheWrap } from '@/lib/cache';

/** 分类列表（含内容数）变动低频：公共部分缓存，关注态按登录用户单独拼 */
export async function GET(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    const base = await cacheWrap('categories:list', 120, async () => {
      const rows = await query<any>(
        `SELECT c.*, (SELECT COUNT(*) FROM contents x WHERE ${visibilityWhere(null, false, 'x').sql} AND x.category_id=c.id AND x.status='published' AND x.deleted_at IS NULL) content_count
         FROM categories c WHERE c.status=1 ORDER BY c.kind,c.sort,c.id`,
      );
      return rows.map(mapCategory);
    }, ['taxonomy']);
    if (!viewer) return ok(base);
    const follows = await query<{ target_id: number }>(
      "SELECT target_id FROM follows WHERE follower_id=? AND target_type='category'",
      [viewer.id],
    );
    const followed = new Set(follows.map((row) => Number(row.target_id)));
    return ok(base.map((item) => ({ ...item, followed: followed.has(item.id) })));
  } catch (error) { return fail(error); }
}
