import type { NextRequest } from 'next/server';
import { execute } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';

export async function POST(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
        ('id' in body && (!['number', 'string'].includes(typeof body.id) || !Number.isSafeInteger(Number(body.id)) || Number(body.id) <= 0)) ||
        ('categories' in body && (!Array.isArray(body.categories) || !body.categories.length ||
          body.categories.some((s: unknown) => typeof s !== 'string' || !s.trim()))) ||
        Object.keys(body).some(k => k !== 'id' && k !== 'categories')) {
      throw new ApiError(400, '通知参数无效', 'bad_request');
    }
    const cats: string[] = body.categories ?? [];
    const catSql = cats.length ? `AND category IN (${cats.map(() => '?').join(',')})` : '';
    if (body.id) await execute('UPDATE notifications SET is_read=1 WHERE id=? AND user_id=?', [Number(body.id), viewer.id]);
    else await execute(`UPDATE notifications SET is_read=1 WHERE user_id=? ${catSql}`, [viewer.id, ...cats]);
    return ok({ ok: true });
  } catch (error) { return fail(error); }
}