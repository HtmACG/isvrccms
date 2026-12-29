import type { NextRequest } from 'next/server';
import { randomBytes } from 'node:crypto';
import { execute, one } from '@/lib/db';
import { ApiError, fail, ok } from '@/lib/http';
import { sendMail } from '@/lib/mail';
import { consumeImageCaptcha } from '@/lib/captcha';
import { getSettings, text } from '@/lib/settings';

export const dynamic = 'force-dynamic';

/** 找回密码（链接式）：输入注册邮箱 + 图形验证码 → 发送含重置链接的邮件。
 *  链接指向 /reset-password?token=...，30 分钟有效、一次性。未注册邮箱返回一致响应防枚举。 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const email = String(body.email || '').trim().toLowerCase();
    if (!email) throw new ApiError(400, '请输入注册邮箱', 'bad_request');
    await consumeImageCaptcha(body.captchaId, body.captchaCode);
    const settings = await getSettings();
    const devAllowed = process.env.NODE_ENV !== 'production' && process.env.DEV_CODE_ECHO !== '0';
    const user = await one<{ id: number; nickname: string }>('SELECT id,nickname FROM users WHERE email=? LIMIT 1', [email]);
    if (!user) return ok({ sent: true }, '重置链接已发送');
    const recent = await one<{ id: number }>('SELECT id FROM password_resets WHERE email=? AND created_at > DATE_SUB(NOW(), INTERVAL 60 SECOND) ORDER BY id DESC LIMIT 1', [email]);
    if (recent) throw new ApiError(429, '发送过于频繁，请 60 秒后再试', 'too_many_requests');
    const token = randomBytes(32).toString('hex');
    await execute('INSERT INTO password_resets (token,user_id,email,expires_at) VALUES (?,?,?,DATE_ADD(NOW(), INTERVAL 30 MINUTE))', [token, user.id, email]);
    const base = text(settings.site_url) || process.env.SITE_URL || request.nextUrl.origin;
    const link = `${base.replace(/\/$/, '')}/reset-password?token=${token}`;
    const mail = await sendMail(email, '重置密码链接', `<p>你好，${user.nickname}：</p><p>我们收到了你的重置密码请求。请点击下方链接设置新密码（30 分钟内有效，仅可使用一次）：</p><p><a href="${link}">${link}</a></p><p>若非本人操作，请忽略本邮件，你的密码不会改变。</p>`);
    if (!mail.sent && !devAllowed) throw new ApiError(503, '邮件服务未配置，请联系管理员', 'mail_unconfigured');
    if (!mail.sent && process.env.NODE_ENV !== 'production') console.info(`[auth] 重置密码链接 ${email}: ${link}`);
    return ok({ sent: mail.sent, devLink: mail.sent || !devAllowed ? undefined : link }, mail.sent ? '重置链接已发送' : '邮件服务未配置，重置链接已显示');
  } catch (error) { return fail(error); }
}