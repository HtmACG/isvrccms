import type { NextRequest } from 'next/server';
import { execute, one, query } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';
import { getCreatorState, creatorEligibility, CREATOR_MIN_AGE_DAYS } from '@/lib/creator';
import { getSettings, numeric, text } from '@/lib/settings';
import { plain } from '@/lib/sanitize';

export const dynamic = 'force-dynamic';

/** 创作者认证：用户端提交与查询自己的认证申请
 *  认证模板来自后台「认证模板」（cert_templates），申请写入 cert_applications 由后台「认证审核」处理。
 *  管理员（官方）模板不开放自助申请。 */

/** 可自助申请的启用模板（排除官方管理员模板） */
async function listTemplates() {
  return query<any>(
    `SELECT id, name, code, category, description, requirement, need_materials, sort
     FROM cert_templates WHERE status=1 AND code<>'administrator' ORDER BY sort, id`,
  );
}

export async function GET(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const state = await getCreatorState(viewer.id);
    const application = await one<any>(
      `SELECT id, template_id, template_name, reason, materials, status, review_remark, reviewed_at, created_at
       FROM cert_applications WHERE user_id=? ORDER BY id DESC LIMIT 1`,
      [viewer.id],
    );
    const templates = state.isCreator ? [] : await listTemplates();
    const settings = await getSettings();
    return ok({
      isCreator: state.isCreator,
      certified: state.certified,
      certApproved: state.certApproved,
      realnameApproved: state.realnameApproved,
      role: state.role,
      application,
      templates,
      eligibility: await creatorEligibility(viewer.id),
      minAgeDays: CREATOR_MIN_AGE_DAYS,
      quotaMb: numeric(settings.creator_quota_mb, 10240),
      webmasterEmail: text(settings.webmaster_email),
    });
  } catch (error) { return fail(error); }
}

export async function POST(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const state = await getCreatorState(viewer.id);
    if (state.isCreator) throw new ApiError(409, '你已是认证创作者，无需重复申请', 'conflict');
    const pending = await one<any>("SELECT id FROM cert_applications WHERE user_id=? AND status='pending' LIMIT 1", [viewer.id]);
    if (pending) throw new ApiError(409, '你已有待审核的认证申请，请耐心等待审核结果', 'conflict');
    const eligibility = await creatorEligibility(viewer.id);
    if (!eligibility.ok) throw new ApiError(403, `暂不满足申请条件：${eligibility.reasons.join('；')}`, 'not_eligible');
    const body = await request.json().catch(() => null);
    const templateId = Number(body?.template_id);
    if (!Number.isInteger(templateId) || templateId <= 0) throw new ApiError(400, '请选择认证类型', 'bad_request');
    const template = await one<any>("SELECT * FROM cert_templates WHERE id=? AND status=1 AND code<>'administrator' LIMIT 1", [templateId]);
    if (!template) throw new ApiError(400, '认证类型不存在或已停用', 'bad_request');
    const reason = plain(body?.reason || '').trim().slice(0, 500);
    if (!reason) throw new ApiError(400, '请填写申请说明', 'bad_request');
    const materials = plain(body?.materials || '').trim().slice(0, 1000);
    if (Number(template.need_materials) && !materials) throw new ApiError(400, '请填写证明材料（如作品链接或代表作说明）', 'bad_request');
    const result = await execute(
      'INSERT INTO cert_applications (user_id, template_id, template_name, reason, materials, status) VALUES (?,?,?,?,?,?)',
      [viewer.id, template.id, template.name, reason, materials || null, 'pending'],
    );
    return ok({ id: result.insertId, status: 'pending' }, '认证申请已提交，请等待审核', 201);
  } catch (error) { return fail(error); }
}