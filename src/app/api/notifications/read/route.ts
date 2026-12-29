import type { NextRequest } from 'next/server';
import { execute } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';

export async function POST(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const body = await request.json().catch(() => ({}));
    const cats = Array.isArray(body.categories) ? body.categories.map((s: unknown) => String(s)).filter(Boolean) : [];
    const catSql = cats.length ? `AND category IN (${cats.map(() => '?').join(',')})` : '';
    if (body.id) await execute('UPDATE notifications SET is_read=1 WHERE id=? AND user_id=?', [Number(body.id), viewer.id]);
    else await execute(`UPDATE notifications SET is_read=1 WHERE user_id=? ${catSql}`, [viewer.id, ...cats]);
    return ok({ ok: true });
  } catch (error) { return fail(error); }
}