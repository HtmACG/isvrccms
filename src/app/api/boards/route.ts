import { publicBoards } from '@/lib/public-widgets';
import type { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { currentUser, fail, ok } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** 社区板块列表（仅启用板块，含帖子数 / 订阅数 / 当前用户订阅态） */
export async function GET(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    const base = await publicBoards();
    if (!viewer) return ok(base.map((r) => ({ ...r, subscribed: false })));
    const follows = await query<{ target_id: number }>(
      "SELECT target_id FROM follows WHERE follower_id=? AND target_type='board'",
      [viewer.id],
    );
    const subscribed = new Set(follows.map((row) => Number(row.target_id)));
    return ok(base.map((r) => ({ ...r, subscribed: subscribed.has(Number(r.id)) })));
  } catch (error) { return fail(error); }
}
