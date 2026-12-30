import { cacheBump } from '@/lib/cache';
import { moderateComment } from '@/lib/interactions';
import type { NextRequest } from 'next/server';
import { execute, one } from '@/lib/db';
import { currentUser, fail, ok, ApiError, hasPerm } from '@/lib/http';

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const id = Number((await params).id);
    const comment = await one<any>('SELECT * FROM comments WHERE id=?', [id]);
    if (!comment) throw new ApiError(404, '评论不存在', 'not_found');
    if (comment.user_id !== viewer.id && !(await hasPerm(viewer, ['comment:delete', 'comment:edit', 'comment:review']))) throw new ApiError(403, '没有权限', 'forbidden');
    await moderateComment(id,'hidden');
    await cacheBump('home');
    return ok({ id }, '已删除');
  } catch (error) { return fail(error); }
}