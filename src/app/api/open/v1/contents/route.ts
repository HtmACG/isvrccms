import type { NextRequest } from 'next/server';
import { query, one } from '@/lib/db';
import { ApiError, pageParams } from '@/lib/http';
import { contentFromRow, contentSelect, hydrateTags } from '@/lib/content';
import { publishContent } from '@/lib/content-service';
import { escapeLike } from '@/lib/sanitize';
import { apiOk, apiFail, apiOptions, requireApiUser } from '@/lib/open-api';

export const dynamic = 'force-dynamic';

const TYPES = ['post', 'work', 'video', 'article'];

function contentUrl(item: { type?: string; slug?: string | null; id: number }) {
  if (item.type === 'article') return `/article/${item.slug || item.id}`;
  if (item.type === 'work') return `/work/${item.id}`;
  if (item.type === 'video') return `/video/${item.id}`;
  return `/detail/${item.id}`;
}

/** 公开查询已发布内容，方便 AI 校对发布结果 */
export async function GET(request: NextRequest) {
  try {
    const url = new URL(request.url);
    const { page, limit, offset } = pageParams(url, 12);
    const type = url.searchParams.get('type') || 'all';
    const q = (url.searchParams.get('q') || '').trim();
    const where = ['c.deleted_at IS NULL', "c.status='published'", "(c.visibility IS NULL OR c.visibility='' OR c.visibility='public')"];
    const params: any[] = [];
    if (type !== 'all' && TYPES.includes(type)) { where.push('c.type=?'); params.push(type); }
    if (q) { where.push('(c.title LIKE ? OR c.summary LIKE ?)'); params.push(`%${escapeLike(q)}%`, `%${escapeLike(q)}%`); }
    const whereSql = where.join(' AND ');
    const rows = await query<any>(`${contentSelect} WHERE ${whereSql} ORDER BY c.published_at DESC, c.created_at DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);
    const count = await one<{ c: number }>(`SELECT COUNT(*) c FROM contents c WHERE ${whereSql}`, params);
    const items = await hydrateTags(rows.map(contentFromRow));
    return apiOk(request, {
      items: items.map((item) => ({ ...item, url: contentUrl(item) })),
      pagination: { page, limit, total: count?.c || 0, totalPages: Math.max(1, Math.ceil((count?.c || 0) / limit)) },
    });
  } catch (error) { return apiFail(request, error); }
}

/** 发布内容：Token + IP 白名单鉴权 */
export async function POST(request: NextRequest) {
  try {
    const actor = await requireApiUser(request);
    const body = await request.json().catch(() => { throw new ApiError(400, '请求体必须是合法 JSON', 'bad_request'); });
    if (body?.type && !TYPES.includes(body.type)) throw new ApiError(400, `type 仅支持 ${TYPES.join(' / ')}`, 'bad_request');
    const { item, message } = await publishContent(request, actor, body || {}, 'api');
    return apiOk(request, { ...item, url: contentUrl(item) }, message, 201);
  } catch (error) { return apiFail(request, error); }
}

export function OPTIONS() {
  return apiOptions();
}
