import type { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { execute, one } from '@/lib/db';
import { currentUser, fail, ApiError } from '@/lib/http';
import { COOKIE_NAME, cookieOptions, signToken } from '@/lib/auth';
import { getSettings } from '@/lib/settings';
import { assertPasswordPolicy } from '@/lib/password';

/**
 * 修改密码：当前密码 + 绑定邮箱验证码（purpose='change_password'，由 /api/me/password/code 下发）。
 * 顺序：校验当前密码 → 校验邮箱验证码 → 校验新密码强度 → 落库并消费验证码。
 */
export async function PATCH(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const body = await request.json();
    const row = await one<any>('SELECT password, email FROM users WHERE id=?', [viewer.id]);
    if (!row || !(await bcrypt.compare(String(body.currentPassword || ''), row.password))) throw new ApiError(400, '当前密码不正确', 'bad_request');
    const email = String(row.email || '').trim().toLowerCase();
    if (!email) throw new ApiError(400, '账号未绑定邮箱，无法修改密码', 'bad_request');
    const emailCode = String(body.emailCode || '').trim();
    if (!emailCode) throw new ApiError(400, '请输入邮箱验证码', 'bad_request');
    const record = await one<any>('SELECT * FROM email_codes WHERE email=? AND purpose=? AND used=0 AND expires_at > NOW() ORDER BY id DESC LIMIT 1', [email, 'change_password']);
    if (!record || (record.attempts ?? 0) >= 5) throw new ApiError(400, '邮箱验证码不正确或已过期', 'bad_request');
    if (record.code !== emailCode) {
      await execute('UPDATE email_codes SET attempts=attempts+1 WHERE id=?', [record.id]);
      throw new ApiError(400, '邮箱验证码不正确或已过期', 'bad_request');
    }
    const next = String(body.newPassword || '');
    assertPasswordPolicy(next, await getSettings(), '新密码');
    await execute('UPDATE users SET password=?, token_version=token_version+1 WHERE id=?', [await bcrypt.hash(next, 10), viewer.id]);
    await execute('UPDATE email_codes SET used=1 WHERE id=?', [record.id]);
    const user = await one<any>('SELECT * FROM users WHERE id=?', [viewer.id]);
    const response = NextResponse.json({ code: 200, message: '密码已修改', data: null });
    response.cookies.set(COOKIE_NAME, await signToken(user), cookieOptions());
    return response;
  } catch (error) { return fail(error); }
}