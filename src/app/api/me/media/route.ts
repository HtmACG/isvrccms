import { NextRequest } from 'next/server';
import { unlink } from 'node:fs/promises';
import path from 'node:path';
import { query, one, execute } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';
import { assertCreator } from '@/lib/creator';
import { POST as uploadPost } from '@/app/api/upload/route';

export const runtime = 'nodejs';

/** 云盘自定义上传上限 3MB（云盘为创作者能力，仅认证创作者可用） */
const CLOUD_UPLOAD_MAX = 3 * 1024 * 1024;

const KINDS = ['all', 'image', 'video'];
/** 云盘仅图片与视频（历史音频/文件记录不再展示） */
const BASE_WHERE = "user_id=? AND kind IN ('image','video')";

/** 我的云盘：本账号上传记录 + 容量统计（对齐旧版「我的资产 → 云存储」） */
export async function GET(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    await assertCreator(viewer.id, !viewer.adminPending);
    const sp = request.nextUrl.searchParams;
    const page = Math.max(1, Number(sp.get('page')) || 1);
    const pageSize = Math.min(48, Math.max(1, Number(sp.get('pageSize')) || 12));
    const kind = KINDS.includes(String(sp.get('kind'))) ? String(sp.get('kind')) : 'all';
    const where = kind === 'all' ? BASE_WHERE : `${BASE_WHERE} AND kind=?`;
    const args: unknown[] = kind === 'all' ? [viewer.id] : [viewer.id, kind];
    const list = await query<any>(`SELECT id,url,name,kind,size,width,height,duration,storage_driver,created_at FROM media_files WHERE ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, [...args, pageSize, (page - 1) * pageSize]);
    const count = await one<{ c: number }>(`SELECT COUNT(*) c FROM media_files WHERE ${where}`, args);
    const sum = await one<{ totalCount: number; totalSize: number }>(`SELECT COUNT(*) totalCount, COALESCE(SUM(size),0) totalSize FROM media_files WHERE ${BASE_WHERE}`, [viewer.id]);
    const kinds = await query<{ kind: string; c: number }>(`SELECT kind, COUNT(*) c FROM media_files WHERE ${BASE_WHERE} GROUP BY kind`, [viewer.id]);
    const byKind: Record<string, number> = {};
    for (const k of kinds) byKind[k.kind] = Number(k.c);
    return ok({ list, total: Number(count?.c || 0), stats: { totalCount: Number(sum?.totalCount || 0), totalSize: Number(sum?.totalSize || 0), byKind } });
  } catch (error) { return fail(error); }
}

/** 云盘自定义媒体上传：仅图片、单个 ≤ 3MB；通过后复用通用上传逻辑（类型白名单 / 配额 / 压缩水印 / 收录云盘） */
export async function POST(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    await assertCreator(viewer.id, !viewer.adminPending);
    const ct = request.headers.get('content-type') || '';
    if (!ct.includes('multipart/form-data')) throw new ApiError(400, '请选择文件', 'bad_request');
    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File)) throw new ApiError(400, '请选择文件', 'bad_request');
    if (!String(file.type).startsWith('image/')) throw new ApiError(400, '云盘自定义媒体仅支持图片（JPG、PNG、GIF、WEBP）', 'bad_request');
    if (file.size <= 0) throw new ApiError(400, '文件为空', 'bad_request');
    if (file.size > CLOUD_UPLOAD_MAX) throw new ApiError(400, '云盘上传的媒体不能超过 3MB', 'bad_request');
    const forwarded = new NextRequest(new URL('/api/upload', request.url), {
      method: 'POST',
      headers: { cookie: request.headers.get('cookie') || '' },
      body: form,
    });
    return await uploadPost(forwarded);
  } catch (error) { return fail(error); }
}

/** 删除自己的文件：按 url 校验归属；本地驱动顺带清理物理文件（失败不阻断） */
export async function DELETE(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    await assertCreator(viewer.id, !viewer.adminPending);
    const body = await request.json().catch(() => null);
    const url = String(body?.url || '');
    if (!url) throw new ApiError(400, '缺少文件地址', 'bad_request');
    const row = await one<any>('SELECT id,url,storage_driver FROM media_files WHERE url=? AND user_id=?', [url, viewer.id]);
    if (!row) throw new ApiError(404, '文件不存在或不属于你', 'not_found');
    await execute('DELETE FROM media_files WHERE id=?', [row.id]);
    if (row.storage_driver === 'local' && url.startsWith('/uploads/')) {
      const root = path.join(process.cwd(), 'public', 'uploads');
      const target = path.resolve(root, url.slice('/uploads/'.length));
      if (target.startsWith(root + path.sep)) await unlink(target).catch(() => undefined);
    }
    return ok({ id: row.id }, '已删除');
  } catch (error) { return fail(error); }
}