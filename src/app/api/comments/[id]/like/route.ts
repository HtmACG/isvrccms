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
    const exists = await one('SELECT 1 FROM comment_likes WHERE user_id=? AND comment_id=?', [viewer.id, id]);
    if (exists) {
      const del = await execute('DELETE FROM comment_likes WHERE user_id=? AND comment_id=?', [viewer.id, id]);
      if (del.affectedRows) await execute('UPDATE comments SET like_count=GREATEST(0,like_count-1) WHERE id=?', [id]);
    } else {
      await execute('INSERT INTO comment_likes (user_id,comment_id) VALUES (?,?)', [viewer.id, id]);
      await execute('UPDATE comments SET like_count=like_count+1 WHERE id=?', [id]);
    }
    const row = await one<{ like_count: number }>('SELECT like_count FROM comments WHERE id=?', [id]);
    return ok({ liked: !exists, count: row?.like_count || 0 });
  } catch (error) { return fail(error); }
}