import type { NextRequest } from 'next/server';
import { execute, one } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** 删除单条通知（旧版互动消息 ⋮ 菜单）：仅本人通知可删 */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const { id } = await params;
    const row = await one<any>('SELECT id, user_id FROM notifications WHERE id=?', [Number(id)]);
    if (!row) throw new ApiError(404, '通知不存在', 'not_found');
    if (Number(row.user_id) !== Number(viewer.id)) throw new ApiError(403, '没有权限', 'forbidden');
    await execute('DELETE FROM notifications WHERE id=?', [row.id]);
    return ok(null, '已删除');
  } catch (error) { return fail(error); }
}