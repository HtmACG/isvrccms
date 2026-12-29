import type { NextRequest } from 'next/server';
import { randomInt } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { execute, one } from '@/lib/db';
import { ApiError, fail, ok } from '@/lib/http';
import { sendMail } from '@/lib/mail';
import { consumeImageCaptcha } from '@/lib/captcha';
import { getSettings } from '@/lib/settings';
import { assertPasswordPolicy } from '@/lib/password';
import { purgeExpiredAuthRows } from '@/lib/purge';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const email = String(body.email || '').trim().toLowerCase();
    const user = await one<any>('SELECT id,email FROM users WHERE email=? LIMIT 1', [email]);
    // N-06：devCode 回显显式开关（默认保持 dev 演示行为；dev 对局域网/公网开放时设 DEV_CODE_ECHO=0）
    const devAllowed = process.env.NODE_ENV !== 'production' && process.env.DEV_CODE_ECHO !== '0';
    if (body.code) {
      if (!user) throw new ApiError(400, '验证码不正确或已过期', 'bad_request');
      const record = await one<any>('SELECT * FROM email_codes WHERE email=? AND purpose=? AND used=0 AND expires_at > NOW() ORDER BY id DESC LIMIT 1', [email, 'reset']);
      if (!record || (record.attempts ?? 0) >= 5) throw new ApiError(400, '验证码不正确或已过期', 'bad_request');
      if (record.code !== String(body.code)) {
        await execute('UPDATE email_codes SET attempts=attempts+1 WHERE id=?', [record.id]);
        throw new ApiError(400, '验证码不正确或已过期', 'bad_request');
      }
      const password = String(body.password || '');
      assertPasswordPolicy(password, await getSettings(), '新密码');
      await execute('UPDATE users SET password=?, token_version=token_version+1 WHERE id=?', [await bcrypt.hash(password, 10), user.id]);
      await execute('UPDATE email_codes SET used=1 WHERE id=?', [record.id]);
      return ok(null, '密码已重置，请重新登录');
    }
    // 发送邮箱验证码前必须通过图形验证码
    await consumeImageCaptcha(body.captchaId, body.captchaCode);
    // 模糊化防账号枚举：未注册邮箱返回与已注册一致的响应
    if (!user) return ok({ sent: true }, '验证码已发送');
    const recent = await one<any>('SELECT id FROM email_codes WHERE email=? AND purpose=? AND created_at > DATE_SUB(NOW(), INTERVAL 60 SECOND) ORDER BY id DESC LIMIT 1', [email, 'reset']);
    if (recent) throw new ApiError(429, '发送过于频繁，请 60 秒后再试', 'too_many_requests');
    const code = String(randomInt(100000, 999999));
    await execute('INSERT INTO email_codes (email,code,purpose,expires_at) VALUES (?,?,?,DATE_ADD(NOW(), INTERVAL 10 MINUTE))', [email, code, 'reset']);
    purgeExpiredAuthRows();
    const mail = await sendMail(email, '重置密码验证码', `<p>你的重置密码验证码是：<b style="font-size:20px">${code}</b>，10 分钟内有效。</p>`);
    if (!mail.sent && !devAllowed) throw new ApiError(503, '邮件服务未配置，请联系管理员', 'mail_unconfigured');
    // 邮件未配置时验证码同步打印到服务端控制台：即使关闭回显（DEV_CODE_ECHO=0）本地仍可调试
    if (!mail.sent && process.env.NODE_ENV !== 'production') console.info(`[auth] 重置密码验证码 ${email}: ${code}`);
    return ok({ sent: mail.sent, devCode: mail.sent || !devAllowed ? undefined : code }, mail.sent ? '验证码已发送' : '邮件服务未配置，验证码已显示');
  } catch (error) { return fail(error); }
}
