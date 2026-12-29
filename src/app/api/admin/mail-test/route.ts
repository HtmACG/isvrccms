import type { NextRequest } from 'next/server';
import { requireSuper, fail, ok, ApiError } from '@/lib/http';
import { getSettings } from '@/lib/settings';
import { sendMail } from '@/lib/mail';
import { audit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

/** 邮件测试发送：按后台「邮件设置」SMTP 凭据向指定邮箱发送测试邮件 */
export async function POST(request: NextRequest) {
  try {
    const admin = await requireSuper(request);
    const body = await request.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, '请输入正确的收件邮箱', 'bad_request');
    const s = await getSettings();
    let result: { sent: boolean };
    try {
      result = await sendMail(email, '【测试】邮件服务连通性验证', '<p>这是一封来自后台「邮件设置」的测试邮件，收到即说明 SMTP 配置正确。</p>');
    } catch (e) {
      throw new ApiError(502, `SMTP 发送失败：${e instanceof Error ? e.message.slice(0, 200) : '未知错误'}`, 'mail_error');
    }
    await audit(request, admin.id, 'settings.mail_test', 'settings', undefined, { email, ok: result.sent });
    if (!result.sent) throw new ApiError(503, 'SMTP 未配置或发送失败，请检查主机 / 端口 / 账号 / 密码', 'mail_unconfigured');
    return ok({ email }, '测试邮件已发送');
  } catch (error) { return fail(error); }
}