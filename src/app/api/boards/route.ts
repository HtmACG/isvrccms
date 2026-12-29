import { visibilityWhere } from '@/lib/content';
import type { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { currentUser, fail, ok } from '@/lib/http';
import { cacheWrap } from '@/lib/cache';

export const dynamic = 'force-dynamic';

/** 社区板块列表（仅启用板块，含帖子数 / 订阅数 / 当前用户订阅态） */
export async function GET(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    const base = await cacheWrap('boards:list', 120, async () => {
      const rows = await query<any>(
        `SELECT b.id, b.name, b.slug, b.icon, b.description, b.sort,
          (SELECT COUNT(*) FROM contents x WHERE ${visibilityWhere(null, false, 'x').sql} AND x.board_id=b.id AND x.deleted_at IS NULL AND x.status='published') post_count,
          (SELECT COUNT(*) FROM follows f WHERE f.target_type='board' AND f.target_id=b.id) sub_count
         FROM forum_boards b WHERE b.status=1 ORDER BY b.sort, b.id`,
      );
      return rows;
    }, ['taxonomy']);
    if (!viewer) return ok(base.map((r) => ({ ...r, subscribed: false })));
    const follows = await query<{ target_id: number }>(
      "SELECT target_id FROM follows WHERE follower_id=? AND target_type='board'",
      [viewer.id],
    );
    const subscribed = new Set(follows.map((row) => Number(row.target_id)));
    return ok(base.map((r) => ({ ...r, subscribed: subscribed.has(Number(r.id)) })));
  } catch (error) { return fail(error); }
}
