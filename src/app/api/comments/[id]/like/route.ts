import { changeReaction } from '@/lib/interactions';
import { canViewContent } from '@/lib/content';
import type { NextRequest } from 'next/server';
import { execute, one } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const id = Number((await params).id);
    const comment = await one<any>('SELECT id,like_count,content_id FROM comments WHERE id=? AND status=?', [id, 'visible']);
    if (!comment) throw new ApiError(404, '评论不存在', 'not_found');
    const parent = await one<{ user_id: number; visibility: string }>("SELECT user_id,visibility FROM contents WHERE id=? AND status='published' AND deleted_at IS NULL", [comment.content_id]);
    if (!parent || !(await canViewContent(parent, viewer))) throw new ApiError(404, '内容不存在', 'not_found');
    const body = await request.json().catch(()=>({}));
    const {active,count} = await changeReaction('comment',viewer.id,id,body.active);
    return ok({liked:active,count});
  } catch (error) { return fail(error); }
}