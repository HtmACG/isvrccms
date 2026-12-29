import type { NextRequest } from 'next/server';
import { execute, one } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';
import { getSettings, truthy, text } from '@/lib/settings';
import { plain } from '@/lib/sanitize';
import { aliyunVerifyIdCard, validIdNo } from '@/lib/aliyun-realname';
import { notify } from '@/lib/audit';
import { grantCreatorBenefits } from '@/lib/creator';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const row = await one('SELECT id,type,status,id_no_masked,created_at,reviewed_at,verified_at,reject_reason,CONCAT(LEFT(real_name,1),\'**\') real_name FROM realname_applications WHERE user_id=? ORDER BY id DESC LIMIT 1', [viewer.id]);
    return ok(row);
  } catch (error) { return fail(error); }
}

export async function POST(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const settings = await getSettings();
    if (!truthy(settings.realname_enable)) throw new ApiError(403, '平台暂未开放实名认证', 'forbidden');
    const body = await request.json();
    if (!body.real_name || !body.id_no) throw new ApiError(400, '请填写真实姓名与证件号', 'bad_request');
    const existing = await one<any>('SELECT * FROM realname_applications WHERE user_id=? AND status IN (?,?)', [viewer.id, 'pending', 'approved']);
    if (existing) throw new ApiError(409, '已有待处理或已通过的实名申请', 'conflict');
    const realName = plain(body.real_name).slice(0, 50);
    const idNo = String(body.id_no).trim().toUpperCase();
    const masked = `****${idNo.slice(-4)}`;
    const provider = text(settings.realname_provider, 'manual');
    if (provider === 'aliyun') {
      // 阿里云二要素自动核验：先本地校验格式，再调接口，一致即自动通过
      if (!validIdNo(idNo)) throw new ApiError(400, '身份证号格式不正确，请核对后重试', 'bad_request');
      const verdict = await aliyunVerifyIdCard(realName, idNo);
      if (!verdict.pass) throw new ApiError(400, `实名认证未通过：${verdict.message}`, 'verify_failed');
      const result = await execute(
        "INSERT INTO realname_applications (user_id,nickname,type,real_name,id_no_masked,materials,contact,status,verified_at,reviewed_at) VALUES (?,?,?,?,?,?,?,'approved',NOW(),NOW())",
        [viewer.id, viewer.nickname, body.type || 'idcard', realName, masked, JSON.stringify({ provider: 'aliyun' }), plain(body.contact || '')],
      );
      await notify({ userId: viewer.id, category: 'system', title: '实名认证已通过', content: '你的实名认证已通过阿里云自动核验', link: '/settings/realname' });
      await grantCreatorBenefits(viewer.id);
      return ok({ id: result.insertId, status: 'approved' }, '实名认证已通过', 201);
    }
    const result = await execute('INSERT INTO realname_applications (user_id,nickname,type,real_name,id_no_masked,materials,contact,status) VALUES (?,?,?,?,?,?,?,?)', [viewer.id, viewer.nickname, body.type || 'idcard', realName, masked, null, plain(body.contact || ''), 'pending']);
    return ok({ id: result.insertId, status: 'pending' }, '已提交实名认证', 201);
  } catch (error) { return fail(error); }
}