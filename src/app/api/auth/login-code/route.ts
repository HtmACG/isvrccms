import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { randomInt } from 'node:crypto';
import { execute, one } from '@/lib/db';
import { COOKIE_NAME, cookieOptions, signToken } from '@/lib/auth';
import { ApiError, clientIp, fail, ok } from '@/lib/http';
import { getSettings, truthy } from '@/lib/settings';
import { publicUser } from '@/lib/serialize';
import { sendMail } from '@/lib/mail';
import { consumeImageCaptcha } from '@/lib/captcha';
import { assertNotLocked } from '@/lib/login-guard';
import { banBlockMessage } from '@/lib/ban';
import { notifyLogin } from '@/lib/login-notice';
import { ensureQqEmailAvatar } from '@/lib/qq-avatar';
import { backfillRegLocation } from '@/lib/reg-info';
import { purgeExpiredAuthRows } from '@/lib/purge';

/**
 * 邮箱验证码发送 / 验证码登录：
 * - 仅 {email, purpose?, captchaId, captchaCode}：先校验图形验证码，再发送 6 位邮箱验证码（5 分钟有效，60 秒重发间隔）；
 *   purpose='register' 用于注册（邮箱已注册时模糊化返回），默认 'login'；SMTP 未配置时沿用演示回退（返回 devCode）。
 * - {email, code}：校验验证码并签发会话（仅 login）。
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const settings = await getSettings();
    const purpose = body.purpose === 'register' ? 'register' : 'login';
    if (purpose === 'login' && !truthy(settings.code_login_enable, true)) throw new ApiError(403, '验证码登录暂未开放', 'forbidden');
    if (purpose === 'register' && !truthy(settings.register_enabled, true)) throw new ApiError(403, '注册暂未开放', 'forbidden');
    const email = String(body.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, '请输入正确的邮箱地址', 'bad_request');
    const user = await one<any>('SELECT * FROM users WHERE email=? LIMIT 1', [email]);
    // N-06：devCode 回显显式开关（默认保持 dev 演示行为；dev 对局域网/公网开放时设 DEV_CODE_ECHO=0）
    const devAllowed = process.env.NODE_ENV !== 'production' && process.env.DEV_CODE_ECHO !== '0';
    const banMsg = user ? await banBlockMessage(user) : null;
    if (banMsg) throw new ApiError(403, banMsg, 'banned');
    if (user && user.status !== 1) throw new ApiError(403, '账号已被停用或待管理员审核', 'forbidden');

    if (body.code && purpose === 'login') {
      await assertNotLocked(email, settings);
      if (!user) throw new ApiError(400, '验证码不正确或已过期', 'bad_request');
      const record = await one<any>('SELECT * FROM email_codes WHERE email=? AND purpose=? AND used=0 AND expires_at > NOW() ORDER BY id DESC LIMIT 1', [email, 'login']);
      if (!record || (record.attempts ?? 0) >= 5) throw new ApiError(400, '验证码不正确或已过期', 'bad_request');
      if (record.code !== String(body.code).trim()) {
        await execute('UPDATE email_codes SET attempts=attempts+1 WHERE id=?', [record.id]);
        throw new ApiError(400, '验证码不正确或已过期', 'bad_request');
      }
      await execute('UPDATE email_codes SET used=1 WHERE id=?', [record.id]);
      await ensureQqEmailAvatar(user);
      const token = await signToken(user);
      const response = NextResponse.json({ code: 200, message: '登录成功', data: { user: publicUser(user, true) } });
      response.cookies.set(COOKIE_NAME, token, cookieOptions());
      await execute('UPDATE users SET last_login_at=NOW(), last_login_ip=? WHERE id=?', [clientIp(request), user.id]);
      backfillRegLocation(user, request);
      await notifyLogin(user.id, request, '验证码登录');
      return response;
    }
    // 发送邮箱验证码前必须通过图形验证码
    await consumeImageCaptcha(body.captchaId, body.captchaCode);
    // 模糊化防账号枚举：login 未注册 / register 已注册 均返回一致响应
    if (purpose === 'login' ? !user : Boolean(user)) return ok({ sent: true }, '验证码已发送');
    const recent = await one<any>('SELECT id FROM email_codes WHERE email=? AND purpose=? AND created_at > DATE_SUB(NOW(), INTERVAL 60 SECOND) ORDER BY id DESC LIMIT 1', [email, purpose]);
    if (recent) throw new ApiError(429, '发送过于频繁，请 60 秒后再试', 'too_many_requests');
    const code = String(randomInt(100000, 999999));
    await execute('INSERT INTO email_codes (email,code,purpose,expires_at) VALUES (?,?,?,DATE_ADD(NOW(), INTERVAL 5 MINUTE))', [email, code, purpose]);
    purgeExpiredAuthRows();
    const mail = await sendMail(email, purpose === 'register' ? '注册验证码' : '登录验证码', `<p>你的${purpose === 'register' ? '注册' : '登录'}验证码是：<b style="font-size:20px">${code}</b>，5 分钟内有效。如非本人操作请忽略。</p>`);
    if (!mail.sent && !devAllowed) throw new ApiError(503, '邮件服务未配置，请联系管理员', 'mail_unconfigured');
    // 邮件未配置时验证码同步打印到服务端控制台：即使关闭回显（DEV_CODE_ECHO=0）本地仍可调试
    if (!mail.sent && process.env.NODE_ENV !== 'production') console.info(`[auth] ${purpose} 验证码 ${email}: ${code}`);
    return ok({ sent: mail.sent, devCode: mail.sent || !devAllowed ? undefined : code }, mail.sent ? '验证码已发送' : '邮件服务未配置，验证码已显示');
  } catch (error) { return fail(error); }
}