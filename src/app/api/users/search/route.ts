import type { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';
import { escapeLike } from '@/lib/sanitize';

export const dynamic = 'force-dynamic';

/** 用户搜索（@提及联想等场景）：登录可用，最多 8 条，仅返回公开字段 */
export async function GET(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const q = (new URL(request.url).searchParams.get('q') || '').trim();
    if (!q) return ok([]);
    const rows = await query<any>(
      'SELECT id, username, nickname, avatar FROM users WHERE status=1 AND (nickname LIKE ? OR username LIKE ?) ORDER BY id LIMIT 8',
      [`%${escapeLike(q)}%`, `%${escapeLike(q)}%`],
    );
    return ok(rows);
  } catch (error) { return fail(error); }
}