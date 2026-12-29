import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { randomBytes } from 'node:crypto';
import { OAUTH_PROVIDERS, qqAuthorizeUrl, qqOAuthConfig, type OAuthProvider } from '@/lib/oauth';
import { currentUser, requestOrigin } from '@/lib/http';
import { baseCookieOptions } from '@/lib/auth';
import { safeNext } from '@/lib/sanitize';

/** 发起 QQ 互联授权：mode=bind 为已登录用户绑定 QQ；未配置/未登录时回对应页面提示；已配置时 302 到 QQ 互联官方授权页 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const origin = requestOrigin(request);
  const bind = request.nextUrl.searchParams.get('mode') === 'bind';
  const back = (msg: string) => {
    const target = bind
      ? `/settings?oauth_error=${encodeURIComponent(msg)}`
      : `/login?oauth_error=${encodeURIComponent(msg)}`;
    return NextResponse.redirect(new URL(target, origin), 302);
  };
  if (!OAUTH_PROVIDERS.includes(provider as OAuthProvider)) return back('不支持的登录方式');
  if (bind) {
    const viewer = await currentUser(request);
    if (!viewer) return back('请先登录后再绑定 QQ');
  }
  const cfg = await qqOAuthConfig(origin);
  if (!cfg.appId || !cfg.appKey) {
    return back('QQ 登录未配置：请在后台「注册登录 → 第三方登录」填写 QQ 互联 AppID 与 AppKey');
  }
  const p = provider as OAuthProvider;
  const state = randomBytes(16).toString('hex');
  const response = NextResponse.redirect(qqAuthorizeUrl({ appId: cfg.appId, redirectUri: cfg.redirectUri, state }), 302);
  // OAuth 临时 Cookie 与登录态共用 COOKIE_DOMAIN：用户先访问 htmacg.com 再 301 到 www.htmacg.com 时 state 不会丢
  response.cookies.set('oauth_state', bind ? `${p}:${state}:bind` : `${p}:${state}`, { ...baseCookieOptions(), maxAge: 600 });
  const next = bind ? '/settings?oauth=qq_bound' : (request.nextUrl.searchParams.get('next') || '/');
  response.cookies.set('oauth_next', safeNext(next), { ...baseCookieOptions(), maxAge: 600 });
  return response;
}