import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { execute, one } from '@/lib/db';
import { baseCookieOptions, COOKIE_NAME, cookieOptions, signToken } from '@/lib/auth';
import { clientIp, currentUser, requestOrigin } from '@/lib/http';
import { plain, safeNext } from '@/lib/sanitize';
import { OAUTH_PROVIDERS, exchangeQqProfile, qqOAuthConfig, type OAuthProvider } from '@/lib/oauth';
import { resolveQqAvatar, syncQqAvatarForUser } from '@/lib/qq-avatar';
import { banBlockMessage } from '@/lib/ban';
import { collectRegInfo, backfillRegLocation } from '@/lib/reg-info';
import { notifyLogin } from '@/lib/login-notice';
import { getSettings, truthy } from '@/lib/settings';

/** QQ 互联授权回调：state 校验 → 换码取资料 → 绑定登录 / 绑定当前账号 / 自动建号 → 签发会话 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const origin = requestOrigin(request);
  const stateCookie = request.cookies.get('oauth_state')?.value || '';
  // state Cookie 末尾带 :bind 表示「已登录用户绑定 QQ」，不与普通登录混淆
  const bindMode = stateCookie.endsWith(':bind');
  const clearOAuthCookies = (res: NextResponse) => {
    res.cookies.set('oauth_state', '', { ...baseCookieOptions(), maxAge: 0 });
    res.cookies.set('oauth_next', '', { ...baseCookieOptions(), maxAge: 0 });
  };
  const back = (msg: string) => {
    const target = bindMode
      ? `/settings?oauth_error=${encodeURIComponent(msg)}`
      : `/login?oauth_error=${encodeURIComponent(msg)}`;
    const res = NextResponse.redirect(new URL(target, origin), 302);
    clearOAuthCookies(res);
    return res;
  };
  if (!OAUTH_PROVIDERS.includes(provider as OAuthProvider)) return back('不支持的登录方式');
  const p = provider as OAuthProvider;
  const query = request.nextUrl.searchParams;
  // QQ 互联授权失败/取消时会回传 error + error_description（如 100010 回调地址不合法），直接透出原因
  const qqError = query.get('error');
  if (qqError) return back(`QQ 授权失败：${query.get('error_description') || qqError}`);
  const code = query.get('code');
  const state = query.get('state');
  if (!code) return back('第三方授权已取消');
  const stateLogin = `${p}:${state}`;
  const stateBind = `${p}:${state}:bind`;
  const isBind = Boolean(state && stateCookie === stateBind);
  if (!state || (!isBind && stateCookie !== stateLogin)) return back('授权状态校验失败，请重新发起登录');
  const cfg = await qqOAuthConfig(origin);
  if (!cfg.appId || !cfg.appKey) return back('QQ 登录未配置：请在后台「注册登录 → 第三方登录」填写 AppID 与 AppKey');
  try {
    const bindViewer = isBind ? await currentUser(request) : null;
    if (isBind && !bindViewer) return back('请先登录后再绑定 QQ');
    const profile = await exchangeQqProfile(cfg, code);
    const qqAvatar = await resolveQqAvatar(profile.uid, profile.avatar);

    if (isBind && bindViewer) {
      const existing = await one<any>('SELECT * FROM user_oauth WHERE provider=? AND provider_uid=?', [p, profile.uid]);
      if (existing && Number(existing.user_id) !== Number(bindViewer.id)) return back('该 QQ 已绑定其他账号，请先解绑后再试');
      if (!existing) await execute('INSERT INTO user_oauth (user_id,provider,provider_uid) VALUES (?,?,?)', [bindViewer.id, p, profile.uid]);
      const full = await one<any>('SELECT * FROM users WHERE id=?', [bindViewer.id]);
      if (!full) return back('当前账号不存在');
      await syncQqAvatarForUser(full, qqAvatar);
      const next = request.cookies.get('oauth_next')?.value || '/settings?oauth=qq_bound';
      const response = NextResponse.redirect(new URL(safeNext(next), origin), 302);
      clearOAuthCookies(response);
      return response;
    }

    const link = await one<any>('SELECT * FROM user_oauth WHERE provider=? AND provider_uid=?', [p, profile.uid]);
    let user: any;
    if (link) {
      user = await one<any>('SELECT * FROM users WHERE id=?', [link.user_id]);
      if (!user) return back('绑定的账号已被删除');
    } else {
      // 新 QQ 登录先按 QQ 邮箱查重：命中已有邮箱账号时直接绑定该账号，避免同一邮箱重复注册账号
      let user: any = null;
      if (profile.email) {
        const matched = await one<any>('SELECT * FROM users WHERE LOWER(email)=? LIMIT 1', [profile.email]);
        if (matched) {
          const linked = await one<any>('SELECT provider_uid FROM user_oauth WHERE user_id=? AND provider=?', [matched.id, p]);
          if (linked && linked.provider_uid !== profile.uid) return back('该 QQ 邮箱对应的账号已绑定其他 QQ，请先登录该账号后解绑后再试');
          if (!linked) await execute('INSERT INTO user_oauth (user_id,provider,provider_uid) VALUES (?,?,?)', [matched.id, p, profile.uid]);
          user = await one<any>('SELECT * FROM users WHERE id=?', [matched.id]);
          if (!user) return back('匹配的账号已被删除');
        }
      }
      if (!user) {
        // 自动建号同样受注册开关/注册审核约束：关闭注册时第三方登录不能成为 bypass 通道（已绑定老用户不受影响）
        const regSettings = await getSettings();
        if (!truthy(regSettings.register_enabled, true)) return back('注册暂未开放');
        const pending = truthy(regSettings.register_audit, false);
        // 用户名取 provider_uid 片段，昵称/头像取第三方资料（QQ 头像会尝试本地化）；可用 QQ 邮箱写入 email 便于后续查重
        const base = `qq_${profile.uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 16)}`;
        let username = base;
        for (let i = 2; await one('SELECT id FROM users WHERE username=?', [username]); i++) username = `${base}_${i}`;
        const max = await one<{ m: number }>('SELECT MAX(fur_id) m FROM users');
        const furId = (max?.m || 20000) + 1;
        const hash = await bcrypt.hash(randomBytes(24).toString('hex'), 10);
        const reg = await collectRegInfo(request);
        const result = await execute(
          'INSERT INTO users (fur_id,username,nickname,password,email,avatar,qq_avatar,avatar_source,role,status,reg_ip,reg_location,reg_country,reg_isp,reg_device,reg_browser,reg_os,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NOW())',
          [furId, username, plain(profile.nickname).slice(0, 30) || username, hash, profile.email || null, qqAvatar, qqAvatar, qqAvatar ? 'qq' : null, 'user', pending ? 0 : 1, reg.reg_ip, reg.reg_location, reg.reg_country, reg.reg_isp, reg.reg_device, reg.reg_browser, reg.reg_os],
        );
        user = await one<any>('SELECT * FROM users WHERE id=?', [result.insertId]);
        await execute('INSERT INTO user_oauth (user_id,provider,provider_uid) VALUES (?,?,?)', [user.id, p, profile.uid]);
        if (pending) return back('注册成功，请等待管理员审核后再登录');
      }
    }
    const oauthBanMsg = await banBlockMessage(user);
    if (oauthBanMsg) return back(oauthBanMsg);
    if (user.status !== 1) return back('账号已被停用');
    // 历史 QQ 绑定账号缺邮箱时，若 QQ 资料返回可用邮箱则补全（不覆盖已有邮箱或其他账号占用的邮箱）
    if (!user.email && profile.email) {
      const taken = await one<any>('SELECT id FROM users WHERE LOWER(email)=? AND id<>? LIMIT 1', [profile.email, user.id]);
      if (!taken) {
        await execute("UPDATE users SET email=? WHERE id=? AND (email IS NULL OR email='')", [profile.email, user.id]);
        user.email = profile.email;
      }
    }
    await syncQqAvatarForUser(user, qqAvatar);
    const token = await signToken(user);
    const next = request.cookies.get('oauth_next')?.value || '/';
    const response = NextResponse.redirect(new URL(safeNext(next), origin), 302);
    response.cookies.set(COOKIE_NAME, token, cookieOptions());
    clearOAuthCookies(response);
    await execute('UPDATE users SET last_login_at=NOW(), last_login_ip=? WHERE id=?', [clientIp(request), user.id]);
    backfillRegLocation(user, request);
    await notifyLogin(user.id, request, '第三方登录（QQ）');
    return response;
  } catch (error) {
    return back((error as Error).message || '第三方登录失败');
  }
}