import type { NextRequest } from 'next/server';
import { randomInt } from 'node:crypto';
import { execute, one } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';
import { sendMail } from '@/lib/mail';
import { consumeImageCaptcha } from '@/lib/captcha';
import { purgeExpiredAuthRows } from '@/lib/purge';
import { plain } from '@/lib/sanitize';

/**
 * 修改邮箱：向新邮箱发送 6 位验证码（purpose='change_email'）。
 * 发送前必须通过图形验证码；60 秒重发间隔，10 分钟有效；新邮箱需未被其他账号占用。
 */
export async function POST(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const body = await request.json().catch(() => ({}));
    const email = plain(body.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 190) throw new ApiError(400, '请输入正确的新邮箱地址', 'bad_request');
    const me = await one<any>('SELECT email FROM users WHERE id=? LIMIT 1', [viewer.id]);
    if (String(me?.email || '').trim().toLowerCase() === email) throw new ApiError(400, '新邮箱不能与当前邮箱相同', 'bad_request');
    const taken = await one('SELECT id FROM users WHERE LOWER(email)=? AND id<>? LIMIT 1', [email, viewer.id]);
    if (taken) throw new ApiError(409, '该邮箱已被其他账号使用', 'conflict');
    // 发送邮箱验证码前必须通过图形验证码
    await consumeImageCaptcha(body.captchaId, body.captchaCode);
    const recent = await one<any>("SELECT id FROM email_codes WHERE email=? AND purpose='change_email' AND created_at > DATE_SUB(NOW(), INTERVAL 60 SECOND) ORDER BY id DESC LIMIT 1", [email]);
    if (recent) throw new ApiError(429, '发送过于频繁，请 60 秒后再试', 'too_many_requests');
    const devAllowed = process.env.NODE_ENV !== 'production' && process.env.DEV_CODE_ECHO !== '0';
    const code = String(randomInt(100000, 999999));
    await execute("INSERT INTO email_codes (email,code,purpose,expires_at) VALUES (?,?,'change_email',DATE_ADD(NOW(), INTERVAL 10 MINUTE))", [email, code]);
    purgeExpiredAuthRows();
    const mail = await sendMail(email, '修改邮箱验证码', `<p>你的修改邮箱验证码是：<b style="font-size:20px">${code}</b>，10 分钟内有效。如非本人操作，请忽略此邮件并及时检查账号安全。</p>`);
    if (!mail.sent && !devAllowed) throw new ApiError(503, '邮件服务未配置，请联系管理员', 'mail_unconfigured');
    if (!mail.sent && process.env.NODE_ENV !== 'production') console.info(`[me] 修改邮箱验证码 ${email}: ${code}`);
    return ok({ sent: mail.sent, devCode: mail.sent || !devAllowed ? undefined : code }, mail.sent ? '验证码已发送' : '邮件服务未配置，验证码已显示');
  } catch (error) { return fail(error); }
}