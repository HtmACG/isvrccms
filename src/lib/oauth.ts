import { getSettings } from './settings';
import { ApiError } from './http';

/** 第三方登录目前仅支持 QQ 互联（B 站登录已下线，相关配置不再读取） */
export type OAuthProvider = 'qq';

export const OAUTH_PROVIDERS: OAuthProvider[] = ['qq'];

export interface QqOAuthConfig {
  appId: string;
  appKey: string;
  /** 回调域名的 origin，如 https://www.htmacg.com */
  callbackOrigin: string;
  /** 传给 QQ 互联的 redirect_uri，必须与 QQ 互联后台登记的「网站回调域」完全一致（含路径） */
  redirectUri: string;
}

/** 站内默认 QQ 回调接口；后台只填域名时自动使用该路径 */
export const QQ_OAUTH_CALLBACK_PATH = '/api/auth/oauth/qq/callback';

/** 解析并校验后台填写的回调地址：必须是 http(s) 公网域名，不能带端口 / localhost / 账号信息 */
function parseOAuthUrl(raw: string): URL | null {
  let s = String(raw || '').trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.port) return null;
    if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') return null;
    if (u.username || u.password) return null;
    return u;
  } catch {
    return null;
  }
}

/**
 * 把后台填写的「QQ 回调域名（回源域名）」归一化为 origin。
 * 兼容 www.htmacg.com / https://www.htmacg.com/ / 完整回调地址（自动取 origin 并去掉路径）。
 * 按 QQ 互联文档：回调地址不能用端口号和 localhost（会报 100010 回调地址不合法），带端口的输入直接视为无效。
 */
export function normalizeOAuthOrigin(raw: string): string {
  const u = parseOAuthUrl(raw);
  return u ? u.origin : '';
}

/**
 * 归一化 QQ 互联回调地址（后台登记值）。
 * 按 QQ 互联加强校验要求，redirect_uri 必须与后台「网站回调域」登记的地址完全一致（含路径）：
 * - 只填域名 / 根路径时，使用默认回调接口 /api/auth/oauth/qq/callback；
 * - 填了完整路径（如 https://www.htmacg.com/login 或 .../api/auth/oauth/qq/callback）时保留该路径；
 * - 忽略 query / hash 与末尾斜杠，避免换 code 时 redirect_uri 与 authorize 不一致。
 */
export function normalizeOAuthRedirectUri(raw: string): string {
  const u = parseOAuthUrl(raw);
  if (!u) return '';
  const pathname = (u.pathname || '/').replace(/\/+$/, '') || '/';
  const path = pathname === '/' ? QQ_OAUTH_CALLBACK_PATH : pathname;
  return `${u.origin}${path}`;
}

/**
 * 解析 QQ 互联 OAuth 配置。
 * 回调地址来源优先级：后台「QQ 回调地址（网站回调域）」→ 站点地址(site_url) → 当前请求源。
 * 不能直接用 requestOrigin 作为首选：用户从 htmacg.com 和 www.htmacg.com 访问时 Host 不同，
 * 而 QQ 互联要求 redirect_uri 与登记的回调地址完全一致，域名或路径不一致都会返回 100010。
 */
export async function qqOAuthConfig(requestOrigin: string): Promise<QqOAuthConfig> {
  const s = await getSettings();
  const appId = String(s.oauth_qq_appid || '').trim();
  const appKey = String(s.oauth_qq_appkey || '').trim();
  const configured =
    normalizeOAuthRedirectUri(String(s.oauth_qq_callback_domain || '')) ||
    normalizeOAuthRedirectUri(String(s.site_url || '')) ||
    normalizeOAuthRedirectUri(requestOrigin);
  const redirectUri = configured || `${normalizeOAuthOrigin(requestOrigin)}${QQ_OAUTH_CALLBACK_PATH}`;
  return {
    appId,
    appKey,
    callbackOrigin: normalizeOAuthOrigin(redirectUri),
    redirectUri,
  };
}

/** QQ 互联授权页：response_type=code + state 防 CSRF + scope=get_user_info（不传默认也是该接口，显式写出） */
export function qqAuthorizeUrl(cfg: { appId: string; redirectUri: string; state: string }) {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: cfg.appId,
    redirect_uri: cfg.redirectUri,
    state: cfg.state,
    scope: 'get_user_info',
    display: 'pc',
  });
  return `https://graph.qq.com/oauth2.0/authorize?${params.toString()}`;
}

export interface OAuthProfile { uid: string; nickname: string; avatar: string | null; email: string | null }

/** 从 QQ 资料字段中提取可用邮箱：仅接受合法邮箱格式，且只读取明确的邮箱字段 */
function pickQqEmail(sources: Array<Record<string, any> | null | undefined>): string | null {
  for (const source of sources) {
    if (!source || typeof source !== 'object') continue;
    for (const [key, value] of Object.entries(source)) {
      if (!/e?mail/i.test(key) || typeof value !== 'string') continue;
      const email = value.trim().toLowerCase();
      if (email.length <= 190 && /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) return email;
    }
  }
  return null;
}

/** 部分 QQ 接口在特定权限下会带 QQ 号 / uin：仅取纯数字字段，用于推导 QQ 邮箱 */
function pickQqUin(sources: Array<Record<string, any> | null | undefined>): string | null {
  for (const source of sources) {
    if (!source || typeof source !== 'object') continue;
    for (const key of ['uin', 'qq', 'qq_number', 'qqnum', 'qq_no']) {
      const raw = source[key];
      const value = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
      if (/^[1-9]\d{4,11}$/.test(value)) return value;
    }
  }
  return null;
}

/** QQ 互联部分接口（尤其错误响应）返回 `callback( {...} );` 形式，统一解析为 JSON 对象 */
function parseQqPayload(text: string): Record<string, any> | null {
  let raw = String(text || '').trim();
  const wrapped = /^callback\s*\(\s*([\s\S]*?)\s*\)\s*;?$/.exec(raw);
  if (wrapped) raw = wrapped[1];
  try {
    const data = JSON.parse(raw);
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

/**
 * 用授权码换取 QQ 用户资料（按 QQ 互联 Server-side 文档：token → me 取 openid → get_user_info）。
 * - 换 token 时 redirect_uri 必须与 authorize 一步完全一致；
 * - 错误响应可能是 callback(...) 包裹的 JSON，需用 parseQqPayload 解析并把错误码/描述带出来；
 * - 100010 表示回调地址不合法，直接提示去 QQ 互联后台核对「网站回调域」。
 */
export async function exchangeQqProfile(cfg: QqOAuthConfig, code: string): Promise<OAuthProfile> {
  const ua = { 'User-Agent': 'Mozilla/5.0 (IsvrcCMS OAuth)' };
  const tokenParams = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: cfg.appId,
    client_secret: cfg.appKey,
    code,
    redirect_uri: cfg.redirectUri,
    fmt: 'json',
  });
  const tokenRes = await fetch(`https://graph.qq.com/oauth2.0/token?${tokenParams}`, { headers: ua, signal: AbortSignal.timeout(15000) });
  const token = parseQqPayload(await tokenRes.text());
  const accessToken = String(token?.access_token || '');
  if (!accessToken) {
    const errCode = String(token?.error || '');
    const desc = String(token?.error_description || token?.msg || '无法换取 access_token');
    const hint = errCode === '100010'
      ? `（错误码 100010：请到 QQ 互联后台把「网站回调域」设置为与当前回调地址完全一致：${cfg.redirectUri}，多个用 ; 分隔）`
      : errCode ? `（错误码 ${errCode}）` : '';
    throw new ApiError(502, `QQ 授权失败：${desc}${hint}`, 'oauth_failed');
  }

  const meParams = new URLSearchParams({ access_token: accessToken, fmt: 'json' });
  const meRes = await fetch(`https://graph.qq.com/oauth2.0/me?${meParams}`, { headers: ua, signal: AbortSignal.timeout(15000) });
  const me = parseQqPayload(await meRes.text());
  const openid = String(me?.openid || '');
  if (!openid) {
    throw new ApiError(502, `QQ 授权失败：${String(me?.error_description || me?.msg || '无法获取 openid')}`, 'oauth_failed');
  }

  const infoParams = new URLSearchParams({ access_token: accessToken, oauth_consumer_key: cfg.appId, openid });
  const infoRes = await fetch(`https://graph.qq.com/user/get_user_info?${infoParams}`, { headers: ua, signal: AbortSignal.timeout(15000) });
  const info = parseQqPayload(await infoRes.text());
  if (info && Number(info.ret) !== 0) {
    throw new ApiError(502, `QQ 授权失败：${String(info.msg || `获取用户资料失败（错误码 ${info.ret}）`)}`, 'oauth_failed');
  }
  const directEmail = pickQqEmail([info, me]);
  const qqUin = pickQqUin([info, me]);
  return {
    uid: openid,
    nickname: String(info?.nickname || `QQ用户${openid.slice(0, 6)}`),
    avatar: info?.figureurl_qq_2 || info?.figureurl_qq_1 || info?.figureurl_2 || info?.figureurl_1 || null,
    email: directEmail || (qqUin ? `${qqUin}@qq.com` : null),
  };
}