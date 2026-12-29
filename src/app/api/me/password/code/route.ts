import type { NextRequest } from 'next/server';
import { randomInt } from 'node:crypto';
import { execute, one } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';
import { sendMail } from '@/lib/mail';
import { consumeImageCaptcha } from '@/lib/captcha';
import { purgeExpiredAuthRows } from '@/lib/purge';

/**
 * 修改密码：向当前账号绑定邮箱发送 6 位验证码。
 * 发送前必须通过图形验证码（与登录/找回密码同口径）；60 秒重发间隔，10 分钟有效。
 */
export async function POST(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const row = await one<any>('SELECT email FROM users WHERE id=? LIMIT 1', [viewer.id]);
    const email = String(row?.email || '').trim().toLowerCase();
    if (!email) throw new ApiError(400, '账号未绑定邮箱，无法发送验证码', 'bad_request');
    const body = await request.json();
    // 发送邮箱验证码前必须通过图形验证码
    await consumeImageCaptcha(body.captchaId, body.captchaCode);
    const recent = await one<any>('SELECT id FROM email_codes WHERE email=? AND purpose=? AND created_at > DATE_SUB(NOW(), INTERVAL 60 SECOND) ORDER BY id DESC LIMIT 1', [email, 'change_password']);
    if (recent) throw new ApiError(429, '发送过于频繁，请 60 秒后再试', 'too_many_requests');
    // N-06：devCode 回显显式开关（默认保持 dev 演示行为；dev 对局域网/公网开放时设 DEV_CODE_ECHO=0）
    const devAllowed = process.env.NODE_ENV !== 'production' && process.env.DEV_CODE_ECHO !== '0';
    const code = String(randomInt(100000, 999999));
    await execute('INSERT INTO email_codes (email,code,purpose,expires_at) VALUES (?,?,?,DATE_ADD(NOW(), INTERVAL 10 MINUTE))', [email, code, 'change_password']);
    purgeExpiredAuthRows();
    const mail = await sendMail(email, '修改密码验证码', `<p>你的修改密码验证码是：<b style="font-size:20px">${code}</b>，10 分钟内有效。如非本人操作，请忽略此邮件并及时检查账号安全。</p>`);
    if (!mail.sent && !devAllowed) throw new ApiError(503, '邮件服务未配置，请联系管理员', 'mail_unconfigured');
    // 邮件未配置时验证码同步打印到服务端控制台：即使关闭回显（DEV_CODE_ECHO=0）本地仍可调试
    if (!mail.sent && process.env.NODE_ENV !== 'production') console.info(`[me] 修改密码验证码 ${email}: ${code}`);
    return ok({ sent: mail.sent, devCode: mail.sent || !devAllowed ? undefined : code }, mail.sent ? '验证码已发送' : '邮件服务未配置，验证码已显示');
  } catch (error) { return fail(error); }
}