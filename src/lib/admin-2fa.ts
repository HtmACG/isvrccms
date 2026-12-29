import type { NextRequest, NextResponse } from 'next/server';
import { SignJWT, jwtVerify } from 'jose';
import { one } from './db';
import { getSettings, truthy, numeric } from './settings';
import { secureCookie, type SessionUser } from './auth';

/**
 * 后台二步验证（TOTP 身份验证器）：
 * - 全局开关 settings.admin_2fa_required=1：所有管理员进入后台前必须完成二步验证，未绑定的管理员首次进入引导绑定；
 * - 管理员本人已绑定（admin_2fa.enabled=1）时，即使全局开关关闭，进入后台同样需要输入动态码；
 * - 通过校验后种下独立 HttpOnly 会话凭证 isvrc_admin_2fa（与登录用户 id + token_version 绑定，改密/退出即失效）。
 */
export const ADMIN_2FA_COOKIE = 'isvrc_admin_2fa';

const secretKey = () => {
  const s = process.env.JWT_SECRET;
  if (!s && process.env.NODE_ENV === 'production') throw new Error('JWT_SECRET 未配置：生产环境禁止启动');
  return new TextEncoder().encode(s || 'dev-secret-change-me-please-32chars');
};

const sessionMinutes = (s: Record<string, string>) => Math.min(43200, Math.max(1, numeric(s.session_timeout, 1440)));

export interface Admin2FARow {
  user_id: number;
  secret: string;
  enabled: number;
  last_used_step: number | null;
  enabled_at: string | null;
  created_at: string;
}

export async function getAdmin2FARow(userId: number) {
  return one<Admin2FARow>('SELECT user_id, secret, enabled, last_used_step, enabled_at, created_at FROM admin_2fa WHERE user_id=? LIMIT 1', [userId]);
}

/** 当前请求是否携带有效的「本会话已通过二步验证」凭证 */
export async function hasValidAdmin2FASession(request: NextRequest, user: Pick<SessionUser, 'id' | 'token_version'>): Promise<boolean> {
  const token = request.cookies.get(ADMIN_2FA_COOKIE)?.value;
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { issuer: 'isvrcms', audience: 'isvrcms-admin-2fa' });
    return Number(payload.uid) === Number(user.id) && Number(payload.tv) === Number(user.token_version);
  } catch {
    return false;
  }
}

/** 进入后台是否需要二步验证：全局开关开启，或本人已绑定身份验证器 */
export async function isAdmin2FAEnforced(userId: number): Promise<boolean> {
  const s = await getSettings();
  if (truthy(s.admin_2fa_required, false)) return true;
  const row = await getAdmin2FARow(userId);
  return Boolean(row?.enabled);
}

/** requireAdmin 用：需要二步验证但当前会话尚未通过（未通过应拒绝后台接口） */
export async function isAdmin2FAPending(request: NextRequest, user: Pick<SessionUser, 'id' | 'token_version'>): Promise<boolean> {
  if (!(await isAdmin2FAEnforced(user.id))) return false;
  return !(await hasValidAdmin2FASession(request, user));
}

/** 二步验证通过后种下会话凭证（有效期与会话有效期一致） */
export async function markAdmin2FAVerified(response: NextResponse, user: Pick<SessionUser, 'id' | 'token_version'>) {
  const s = await getSettings();
  const minutes = sessionMinutes(s);
  const token = await new SignJWT({ uid: user.id, tv: user.token_version })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer('isvrcms')
    .setAudience('isvrcms-admin-2fa')
    .setIssuedAt()
    .setExpirationTime(`${minutes}m`)
    .sign(secretKey());
  response.cookies.set(ADMIN_2FA_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: secureCookie(), path: '/', maxAge: minutes * 60 });
}

export function clearAdmin2FA(response: NextResponse) {
  response.cookies.set(ADMIN_2FA_COOKIE, '', { httpOnly: true, sameSite: 'lax', secure: secureCookie(), path: '/', maxAge: 0 });
}

/** 后台前端判定用的二步验证状态：enforced=是否要求二步验证，verified=本会话是否已通过，required=enforced && !verified */
export async function admin2FAProfileState(request: NextRequest, user: Pick<SessionUser, 'id' | 'token_version'>) {
  const [settings, row, verified] = await Promise.all([getSettings(), getAdmin2FARow(user.id), hasValidAdmin2FASession(request, user)]);
  const globalRequired = truthy(settings.admin_2fa_required, false);
  const bound = Boolean(row?.enabled);
  const enforced = globalRequired || bound;
  return {
    globalRequired,
    bound,
    verified,
    enforced,
    required: enforced && !verified,
    enabledAt: row?.enabled_at || null,
  };
}