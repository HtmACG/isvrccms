import { rateLimit } from '@/lib/rate';
import { cacheBump } from '@/lib/cache';
import { createAccount } from '@/lib/accounts';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { execute, one } from '@/lib/db';
import { COOKIE_NAME, cookieOptions, signToken } from '@/lib/auth';
import { ApiError, fail, clientIp } from '@/lib/http';
import { getSettings, truthy } from '@/lib/settings';
import { assertPasswordPolicy } from '@/lib/password';
import { publicUser } from '@/lib/serialize';
import { plain } from '@/lib/sanitize';
import { qqAvatarFromEmail } from '@/lib/qq-avatar';
import { collectRegInfo } from '@/lib/reg-info';

export async function POST(request: NextRequest) {
  try {
    if (!await rateLimit('register:' + clientIp(request), 30, 60000)) throw new ApiError(429, '请稍后再试');
    const body = await request.json();
    const settings = await getSettings();
    if (!truthy(settings.register_enabled, true)) throw new ApiError(403, '注册暂未开放', 'forbidden');
    const username = plain(body.username);
    const nickname = plain(body.nickname || username);
    const password = String(body.password || '');
    const email = String(body.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, '请输入正确的邮箱地址', 'bad_request');
    if (!/^[a-zA-Z0-9_]{3,24}$/.test(username)) throw new ApiError(400, '用户名需为 3-24 位字母、数字或下划线', 'bad_request');
    assertPasswordPolicy(password, settings);
    // 邮箱验证码：后台「注册登录 → 注册邮箱验证」开启时强制（默认开启）
    let codeId: number | undefined;
    if (truthy(settings.register_email_verify, true)) {
      const codeRecord = await one<any>('SELECT * FROM email_codes WHERE email=? AND purpose=? AND used=0 AND expires_at > NOW() ORDER BY id DESC LIMIT 1', [email, 'register']);
      if (!codeRecord || (codeRecord.attempts ?? 0) >= 5) throw new ApiError(400, '邮箱验证码不正确或已过期', 'bad_request');
      if (codeRecord.code !== String(body.code || '').trim()) {
        await execute('UPDATE email_codes SET attempts=attempts+1 WHERE id=?', [codeRecord.id]);
        throw new ApiError(400, '邮箱验证码不正确或已过期', 'bad_request');
      }
      codeId = codeRecord.id;
    }
    const exists = await one('SELECT id FROM users WHERE username = ? LIMIT 1', [username]);
    if (exists) throw new ApiError(409, '用户名已存在', 'conflict');
    const taken = await one('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
    if (taken) throw new ApiError(409, '邮箱已被注册', 'conflict');
    const hash = await bcrypt.hash(password, 10);
    const reg = await collectRegInfo(request);
    // 注册审核：开启后新账号为停用态，需管理员在用户列表启用后方可登录
    const pending = truthy(settings.register_audit, false);
    // QQ 邮箱注册默认使用 QQ 头像，并可在基本资料头像设置中切换
    const qqAvatar = qqAvatarFromEmail(email);
    const result = await createAccount(
      'INSERT INTO users (fur_id,username,nickname,password,email,avatar,qq_avatar,avatar_source,role,status,reg_ip,reg_location,reg_country,reg_isp,reg_device,reg_browser,reg_os,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NOW())',
      [username, nickname, hash, email, qqAvatar, qqAvatar, qqAvatar ? 'qq' : null, 'user', pending ? 0 : 1, reg.reg_ip, reg.reg_location, reg.reg_country, reg.reg_isp, reg.reg_device, reg.reg_browser, reg.reg_os], codeId);
    const user = await one<any>('SELECT * FROM users WHERE id = ?', [result.insertId]);
    if (pending) {
      return NextResponse.json({ code: 200, message: '注册成功，请等待管理员审核', data: { pending: true, user: publicUser(user, true) } });
    }
    await cacheBump('content');
    const token = await signToken(user);
    const response = NextResponse.json({ code: 200, message: '注册成功', data: { user: publicUser(user, true) } });
    response.cookies.set(COOKIE_NAME, token, cookieOptions());
    await execute('UPDATE users SET last_login_ip=? WHERE id=?', [clientIp(request), user.id]);
    return response;
  } catch (error) { return fail(error); }
}