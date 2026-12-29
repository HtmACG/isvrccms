import type { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';
import { contentFromRow, contentSelect, hydrateTags, visibilityWhere } from '@/lib/content';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ type: string }> }) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const { type } = await params;
    const vis = visibilityWhere(viewer.id, false);
    let rows: any[] = [];
    // 收藏 / 点赞 / 历史：仅展示已发布且当前查看者仍可见的内容（私密/仅关注者内容按作者-关注关系过滤）
    if (type === 'favorites') rows = await query<any>(`${contentSelect} JOIN favorites f ON f.content_id=c.id AND f.user_id=? WHERE c.deleted_at IS NULL AND c.status='published' AND ${vis.sql} ORDER BY f.created_at DESC`, [viewer.id, ...vis.params]);
    else if (type === 'likes') rows = await query<any>(`${contentSelect} JOIN likes l ON l.target_type='content' AND l.target_id=c.id AND l.user_id=? WHERE c.deleted_at IS NULL AND c.status='published' AND ${vis.sql} ORDER BY l.created_at DESC`, [viewer.id, ...vis.params]);
    else if (type === 'history') rows = await query<any>(`${contentSelect} JOIN view_history h ON h.content_id=c.id AND h.user_id=? WHERE c.deleted_at IS NULL AND c.status='published' AND ${vis.sql} ORDER BY h.viewed_at DESC`, [viewer.id, ...vis.params]);
    else if (type === 'drafts') rows = await query<any>(`${contentSelect} WHERE c.user_id=? AND c.status='draft' AND c.deleted_at IS NULL ORDER BY c.updated_at DESC`, [viewer.id]);
    else if (type === 'reports') return ok(await query('SELECT * FROM reports WHERE reporter_id=? ORDER BY created_at DESC', [viewer.id]));
    return ok(await hydrateTags(rows.map(contentFromRow)));
  } catch (error) { return fail(error); }
}