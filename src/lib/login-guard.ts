import { execute, one } from './db';
import { truthy, numeric } from './settings';
import type { RawSettings } from './settings';
import { ApiError } from './http';

/* 登录风控：同一账号密码错一次即强制图形验证码；登录成功清零 */
export async function loginFails(username: string): Promise<number> {
  const row = await one<{ fails: number }>('SELECT fails FROM login_fails WHERE username=?', [username]);
  return row?.fails || 0;
}

export async function bumpLoginFails(username: string): Promise<number> {
  await execute(
    'INSERT INTO login_fails (username,fails,updated_at) VALUES (?,1,NOW()) ON DUPLICATE KEY UPDATE fails=fails+1, updated_at=NOW()',
    [username],
  );
  return loginFails(username);
}

export async function clearLoginFails(username: string): Promise<void> {
  await execute('DELETE FROM login_fails WHERE username=?', [username]);
}

export async function captchaRequiredFor(username: string, settings: RawSettings): Promise<boolean> {
  if (truthy(settings.captcha_enable) && truthy(settings.captcha_login)) return true;
  return (await loginFails(username)) >= 1;
}

/** 登录失败锁定：失败次数达到 login_fail_lock 阈值后锁定 15 分钟；0 表示不锁定 */
export async function assertNotLocked(username: string, settings: RawSettings): Promise<void> {
  const threshold = numeric(settings.login_fail_lock, 5);
  if (threshold <= 0) return;
  const row = await one<{ fails: number; updated_at: Date | string }>('SELECT fails, updated_at FROM login_fails WHERE username=?', [username]);
  if (!row || row.fails < threshold) return;
  if (Date.now() - new Date(row.updated_at).getTime() > 15 * 60 * 1000) {
    await clearLoginFails(username);
    return;
  }
  throw new ApiError(423, '密码错误次数过多，账号已临时锁定，请 15 分钟后再试或找回密码', 'locked');
}