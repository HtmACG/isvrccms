import type { NextRequest } from 'next/server';
import { query, one, execute } from '@/lib/db';
import { fail, ok, ApiError, publicCacheHeaders, clientIp } from '@/lib/http';
import { plain, safeUrl } from '@/lib/sanitize';
import { rateLimit } from '@/lib/rate';
import { cacheWrap } from '@/lib/cache';

export const dynamic = 'force-dynamic';

/** 公开：已审核友链列表 */
export async function GET() {
  try {
    const rows = await query("SELECT id,name,url,logo,description FROM friend_links WHERE status='approved' ORDER BY sort,id");
    return ok(rows, 'ok', 200, await publicCacheHeaders());
  } catch (error) { return fail(error); }
}

/** 公开：提交友链申请（待审核） */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    if (!(await rateLimit(`link:${clientIp(request)}`, 20, 3600_000))) throw new ApiError(429, '提交过于频繁，请稍后再试', 'too_many_requests');
    const name = plain(body.name).slice(0, 60);
    const url = safeUrl(body.url);
    if (!name) throw new ApiError(400, '请填写站点名称', 'bad_request');
    if (!url || !/^https?:\/\//i.test(url)) throw new ApiError(400, '请填写合法的站点地址（http/https）', 'bad_request');
    const logo = safeUrl(body.logo);
    const description = plain(body.description).slice(0, 120);
    const dup = await one('SELECT id FROM friend_links WHERE url=?', [url]);
    if (dup) throw new ApiError(400, '该站点已提交过申请', 'bad_request');
    const r = await execute('INSERT INTO friend_links (name,url,logo,description,sort,status) VALUES (?,?,?,?,0,?)', [name, url, logo, description || null, 'pending']);
    return ok({ id: r.insertId }, '申请已提交，等待管理员审核', 201);
  } catch (error) { return fail(error); }
}