import type { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { ApiError } from '@/lib/http';
import { contentFromRow, contentSelect, hydrateTags } from '@/lib/content';
import { deleteContent } from '@/lib/content-service';
import { apiOk, apiFail, apiOptions, requireApiUser } from '@/lib/open-api';

export const dynamic = 'force-dynamic';

function contentUrl(item: { type?: string; slug?: string | null; id: number }) {
  if (item.type === 'article') return `/article/${item.slug || item.id}`;
  if (item.type === 'work') return `/work/${item.id}`;
  if (item.type === 'video') return `/video/${item.id}`;
  return `/detail/${item.id}`;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const kind = request.nextUrl.searchParams.get('type');
    const numericId = /^[0-9]+$/.test(id);
    const matches = await query<any>(contentSelect + ' WHERE c.deleted_at IS NULL AND ' + (numericId ? 'c.id=?' : 'c.slug=?') + (kind ? ' AND c.type=?' : '') + ' LIMIT 2', kind ? [id,kind] : [id]);
    const row = matches.length === 1 ? matches[0] : null;
    if (!row || row.status !== 'published' || (row.visibility && row.visibility !== 'public')) throw new ApiError(404, '内容不存在', 'not_found');
    const item = contentFromRow(row);
    await hydrateTags([item]);
    return apiOk(request, { content: { ...item, url: contentUrl(item) } });
  } catch (error) { return apiFail(request, error); }
}

/** 删除内容：Token + IP 白名单鉴权，作者或管理员可操作 */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireApiUser(request);
    const { id } = await params;
    const result = await deleteContent(request, actor, id, 'api');
    return apiOk(request, result, '已删除');
  } catch (error) { return apiFail(request, error); }
}

export function OPTIONS() {
  return apiOptions();
}
