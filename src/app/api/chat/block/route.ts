import type { NextRequest } from 'next/server';
import { execute, one } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** 拉黑/取消拉黑（旧版会话菜单「拉黑此人」）：toggle 语义；拉黑后双方禁止互发私信（发送端强校验） */
export async function POST(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const body = await request.json();
    const userId = Number(body.userId || 0);
    if (!userId || userId === viewer.id) throw new ApiError(400, '无效的拉黑对象', 'bad_request');
    const target = await one('SELECT id FROM users WHERE id=?', [userId]);
    if (!target) throw new ApiError(404, '用户不存在', 'not_found');
    const exists = await one('SELECT id FROM user_blocks WHERE blocker_id=? AND blocked_id=?', [viewer.id, userId]);
    if (exists) {
      await execute('DELETE FROM user_blocks WHERE blocker_id=? AND blocked_id=?', [viewer.id, userId]);
      return ok({ blocked: false }, '已取消拉黑');
    }
    await execute('INSERT INTO user_blocks (blocker_id, blocked_id) VALUES (?,?)', [viewer.id, userId]);
    return ok({ blocked: true }, '已拉黑该用户');
  } catch (error) { return fail(error); }
}

/** 查询当前用户对某人的拉黑状态（会话菜单回显用） */
export async function GET(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const userId = Number(new URL(request.url).searchParams.get('userId') || 0);
    const exists = userId ? await one('SELECT id FROM user_blocks WHERE blocker_id=? AND blocked_id=?', [viewer.id, userId]) : null;
    return ok({ blocked: !!exists });
  } catch (error) { return fail(error); }
}