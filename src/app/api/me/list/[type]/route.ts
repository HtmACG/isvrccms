import type { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';
import { contentFromRow, cardSelect, historyCardSelect, hydrateTags, visibilityWhere } from '@/lib/content';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ type: string }> }) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const { type } = await params;
    const vis = visibilityWhere(viewer.id, false);
    let rows: any[] = [];
    // 收藏 / 点赞 / 历史：仅展示已发布且当前查看者仍可见的内容（私密/仅关注者内容按作者-关注关系过滤）
    if (type === 'favorites') rows = await query<any>(`${cardSelect} JOIN favorites f ON f.content_id=c.id AND f.user_id=? WHERE c.deleted_at IS NULL AND c.status='published' AND ${vis.sql} ORDER BY f.created_at DESC`, [viewer.id, ...vis.params]);
    else if (type === 'likes') rows = await query<any>(`${cardSelect} JOIN likes l ON l.target_type='content' AND l.target_id=c.id AND l.user_id=? WHERE c.deleted_at IS NULL AND c.status='published' AND ${vis.sql} ORDER BY l.created_at DESC`, [viewer.id, ...vis.params]);
    else if (type === 'history') {
      const sp = request.nextUrl.searchParams;
      const limit = Number(sp.get('limit') ?? 20);
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) throw new ApiError(400, '无效分页大小');
      const cursor = sp.get('cursor');
      const args = [viewer.id, ...vis.params];
      let before = '';
      if (cursor) {
        const match = /^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\|([1-9]\d{0,19})$/.exec(cursor);
        if (!match || !Number.isFinite(Date.parse(match[1].replace(' ', 'T') + 'Z'))) throw new ApiError(400, '无效历史游标');
        before = ' AND (h.viewed_at < ? OR (h.viewed_at = ? AND h.id < ?))';
        args.push(match[1],match[1],match[2]);
      }
      rows = await query<any>(historyCardSelect +
        " JOIN view_history h ON h.content_id=c.id AND h.user_id=? WHERE c.deleted_at IS NULL AND c.status='published' AND " +
        vis.sql + before + ' ORDER BY h.viewed_at DESC,h.id DESC LIMIT ?', [...args,limit+1]);
      const last = rows[limit-1];
      const items = await hydrateTags(rows.slice(0,limit).map(contentFromRow));
      // 旧客户端不传分页参数，仍按数组读取首屏。
      if (!sp.has('limit') && !cursor) return ok(items);
      return ok({ items, nextCursor: rows.length > limit ? last.viewed_at + '|' + last.history_id : null });
    } else if (type === 'drafts') rows = await query<any>(`${cardSelect} WHERE c.user_id=? AND c.status='draft' AND c.deleted_at IS NULL ORDER BY c.updated_at DESC`, [viewer.id]);
    else if (type === 'reports') return ok(await query('SELECT * FROM reports WHERE reporter_id=? ORDER BY created_at DESC', [viewer.id]));
    return ok(await hydrateTags(rows.map(contentFromRow)));
  } catch (error) { return fail(error); }
}