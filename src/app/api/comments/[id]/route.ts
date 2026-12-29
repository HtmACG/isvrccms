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
    // 只对「可见 → 隐藏」成功的那一次扣计数：重复 DELETE / 并发删除不再把 comment_count 刷低
    const hidden = await execute("UPDATE comments SET status='hidden' WHERE id=? AND status='visible'", [id]);
    if (hidden.affectedRows) await execute('UPDATE contents SET comment_count=GREATEST(0,comment_count-1) WHERE id=?', [comment.content_id]);
    return ok({ id }, '已删除');
  } catch (error) { return fail(error); }
}