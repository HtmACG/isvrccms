import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { execute, one, query } from '@/lib/db';
import { COOKIE_NAME, cookieOptions, signToken } from '@/lib/auth';
import { currentUser, fail, ok, ApiError, clientIp } from '@/lib/http';
import { getSettings, truthy } from '@/lib/settings';
import { publicUser } from '@/lib/serialize';
import { bumpLoginFails, captchaRequiredFor, clearLoginFails, assertNotLocked } from '@/lib/login-guard';
import { banBlockMessage } from '@/lib/ban';
import { notifyLogin } from '@/lib/login-notice';
import { ensureQqEmailAvatar } from '@/lib/qq-avatar';
import { backfillRegLocation } from '@/lib/reg-info';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const settings = await getSettings();
    const username = String(body.username || '').trim();
    // 先定位账号，风控键统一按 user_id 计：用户名 / 邮箱写法共用同一计数器，杜绝「换写法绕过验证码/锁定」
    const user = await one<any>(
      'SELECT * FROM users WHERE username = ? OR email = ? LIMIT 1',
      [username, username],
    );
    // 不存在的账号用归一化哈希作键：失败表现与真实账号一致，防账号枚举
    const riskKey = user
      ? `uid:${user.id}`
      : `anon:${createHash('sha256').update(username.toLowerCase()).digest('hex').slice(0, 32)}`;
    await assertNotLocked(riskKey, settings);
    if (await captchaRequiredFor(riskKey, settings)) {
      const cid = String(body.captchaId || '');
      const ccode = String(body.captchaCode || '').trim();
      if (!cid || !ccode) throw new ApiError(428, '请输入图形验证码', 'captcha_required');
      const row = await one<{ code: string }>('SELECT code FROM captchas WHERE id = ? AND expires_at > NOW()', [cid]);
      // 填了但不对（含过期）：提示验证码错误，与"没填"区分开（验证码哈希入库，比对同样取哈希）
      const givenHash = createHash('sha256').update(ccode.toLowerCase()).digest('hex');
      if (!row || row.code !== givenHash) throw new ApiError(428, '验证码错误', 'captcha_invalid');
      await execute('DELETE FROM captchas WHERE id = ?', [cid]);
    }
    if (!user || !(await bcrypt.compare(String(body.password || ''), user.password))) {
      await bumpLoginFails(riskKey);
      throw new ApiError(401, '账号或密码错误', 'unauthorized');
    }
    const banMsg = await banBlockMessage(user);
    if (banMsg) throw new ApiError(403, banMsg, 'banned');
    if (user.status !== 1) throw new ApiError(403, '账号已被停用或待管理员审核', 'forbidden');
    await clearLoginFails(riskKey);
    await ensureQqEmailAvatar(user);
    const token = await signToken(user);
    const response = NextResponse.json({ code: 200, message: '登录成功', data: { user: publicUser(user, true) } });
    response.cookies.set(COOKIE_NAME, token, cookieOptions());
    await execute('UPDATE users SET last_login_at=NOW(), last_login_ip=? WHERE id=?', [clientIp(request), user.id]);
    backfillRegLocation(user, request);
    await notifyLogin(user.id, request, '密码登录');
    return response;
  } catch (error) { return fail(error); }
}