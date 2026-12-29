import { SignJWT, jwtVerify } from 'jose';
import type { NextRequest } from 'next/server';
import { getSettings, numeric } from './settings';

export const COOKIE_NAME = 'isvrc_token';
const secret = () => {
  const s = process.env.JWT_SECRET;
  // 生产缺密钥直接失败，禁止回退到可预测的开发串（防伪造会话）
  if (!s && process.env.NODE_ENV === 'production') throw new Error('JWT_SECRET 未配置：生产环境禁止启动');
  return new TextEncoder().encode(s || 'dev-secret-change-me-please-32chars');
};

export interface SessionUser {
  id: number;
  fur_id: number;
  username: string;
  nickname: string;
  avatar: string | null;
  role: string;
  admin_role_id: number | null;
  status: number;
  token_version: number;
  adminPending?: boolean;
}

export async function signToken(user: Pick<SessionUser, 'id' | 'role' | 'token_version'>) {
  // 会话有效期（分钟）：后台「注册登录 → 会话有效期」，默认 1440（1 天），限制 1 分钟 ~ 30 天
  // 兜底值必须与 setup-db.mjs、后台 hint 一致；三处不同步时，缺键的老库会拿到和新建库不同的会话时长。
  const minutes = Math.min(43200, Math.max(1, numeric((await getSettings()).session_timeout, 1440)));
  return new SignJWT({ id: user.id, role: user.role, tv: user.token_version })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer('isvrcms')
    .setAudience('isvrcms-web')
    .setIssuedAt()
    .setExpirationTime(`${minutes}m`)
    .sign(secret());
}

export async function verifyToken(token: string) {
  try {
    const { payload } = await jwtVerify(token, secret(), { issuer: 'isvrcms', audience: 'isvrcms-web' });
    return payload as { id: number; role: string; tv: number };
  } catch {
    return null;
  }
}

export function tokenFromRequest(request: NextRequest) {
  const header = request.headers.get('authorization') || '';
  if (header.toLowerCase().startsWith('bearer ')) return header.slice(7).trim();
  return request.cookies.get(COOKIE_NAME)?.value || null;
}

export function isAdmin(user: SessionUser | null | undefined) {
  return Boolean(user && (['super', 'admin'].includes(user.role) || user.admin_role_id));
}

export function isSuper(user: SessionUser | null | undefined) {
  return user?.role === 'super';
}

/* Secure 标志必须与站点实际协议一致：
   纯 HTTP 部署（如内网 IP 直连）若强行加 Secure，浏览器不会回传 cookie，登录会静默失效。
   优先读 COOKIE_SECURE，其次按 SITE_URL 的协议判断。 */
export function secureCookie() {
  const flag = process.env.COOKIE_SECURE;
  if (flag === '1' || flag === 'true') return true;
  if (flag === '0' || flag === 'false') return false;
  return (process.env.SITE_URL || '').startsWith('https://');
}

/** Cookie 作用域：配置 COOKIE_DOMAIN（如 .htmacg.com）后，主域名与 www 子域名共用同一份登录态 */
export function cookieDomain() {
  const domain = String(process.env.COOKIE_DOMAIN || '').trim();
  return domain || undefined;
}

/** 通用 Cookie 基础参数（登录态与 OAuth 临时 Cookie 共用，保证跨主域/子域读写的是同一份） */
export function baseCookieOptions() {
  const domain = cookieDomain();
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: secureCookie(),
    path: '/',
    ...(domain ? { domain } : {}),
  };
}

export function cookieOptions() {
  return {
    ...baseCookieOptions(),
    maxAge: 60 * 60 * 24 * 7,
  };
}
