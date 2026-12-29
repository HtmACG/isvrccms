import type { NextRequest } from 'next/server';
import { profileLists } from '@/lib/profile-lists';
import { query } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';
import { contentFromRow, cardSelect, hydrateTags } from '@/lib/content';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ type: string }> }) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const { type } = await params;
    let rows: any[] = [];
    if (type === 'favorites' || type === 'likes' || type === 'history') {
      const sp = request.nextUrl.searchParams;
      const page = await profileLists(viewer.id, viewer.id).page(type === 'likes' ? 'liked' : type, sp);
      // 未指定分页参数的旧客户端仍按数组读取首屏。
      return ok(sp.has('limit') || sp.has('cursor') ? page : page.items);
    } else if (type === 'drafts') rows = await query<any>(`${cardSelect} WHERE c.user_id=? AND c.status='draft' AND c.deleted_at IS NULL ORDER BY c.updated_at DESC`, [viewer.id]);
    else if (type === 'reports') return ok(await query('SELECT * FROM reports WHERE reporter_id=? ORDER BY created_at DESC', [viewer.id]));
    return ok(await hydrateTags(rows.map(contentFromRow)));
  } catch (error) { return fail(error); }
}