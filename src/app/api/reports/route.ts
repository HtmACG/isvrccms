import { auditWrite } from '@/lib/audit';
import type { NextRequest } from 'next/server';
import { execute, one } from '@/lib/db';
import { limitWrites, currentUser, fail, ok, ApiError } from '@/lib/http';
import { safeUrl } from '@/lib/sanitize';

export async function POST(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    await limitWrites('reports',viewer.id,12);
    const body = await request.json();
    const targetType = ['content', 'comment', 'user'].includes(body.targetType) ? body.targetType : 'content';
    const targetId = Number(body.targetId || 0);
    const reason = String(body.reason || '').trim().slice(0, 50);
    if (!targetId || !reason) throw new ApiError(400, '请选择举报原因', 'bad_request');
    // A-08：校验举报目标真实存在，避免脏数据 / 枚举探测
    const table = targetType === 'content' ? 'contents' : targetType === 'comment' ? 'comments' : 'users';
    const exists = await one(`SELECT id FROM ${table} WHERE id=?`, [targetId]);
    if (!exists) throw new ApiError(404, '举报目标不存在', 'not_found');
    const dup = await one('SELECT id FROM reports WHERE reporter_id=? AND target_type=? AND target_id=? AND status=0', [viewer.id, targetType, targetId]);
    if (dup) throw new ApiError(409, '你已举报过该内容', 'conflict');
    // N-05：举报附图统一过 safeUrl（站内 /uploads 或 https 外链），过滤非法值并限量
    const images = (Array.isArray(body.images) ? body.images : []).map((x: unknown) => safeUrl(x)).filter(Boolean).slice(0, 9);
    const result = await execute('INSERT INTO reports (reporter_id,target_type,target_id,reason,detail,images) VALUES (?,?,?,?,?,?)', [viewer.id, targetType, targetId, reason, String(body.detail || '').slice(0, 500), JSON.stringify(images)]);
    await auditWrite(request,viewer.id,'report.create','report',result.insertId);
    return ok({ id: result.insertId }, '举报已提交', 201);
  } catch (error) { return fail(error); }
}