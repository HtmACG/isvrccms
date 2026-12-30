import { rateLimit } from './rate';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { COOKIE_NAME, verifyToken, type SessionUser } from './auth';
import { one, execute } from './db';
import { isAdmin2FAPending } from './admin-2fa';
import { pickClientIp } from './ip-location';

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, message: string, code = 'error') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const bad = (message = '参数错误') => new ApiError(400, message, 'bad_request');
export const unauthorized = (message = '请先登录') => new ApiError(401, message, 'unauthorized');
export const forbidden = (message = '没有权限') => new ApiError(403, message, 'forbidden');
export const notFound = (message = '内容不存在') => new ApiError(404, message, 'not_found');

/** 纯公开接口的浏览器缓存：30s 强缓存 + 2min 后台重验证（含登录态的接口禁止使用） */
export const PUBLIC_CACHE_HEADERS = { 'Cache-Control': 'public, max-age=30, stale-while-revalidate=120' };

/** cache_enable 开关读取（settings 本身已有缓存，这里不再单独做进程内 TTL） */
export async function publicCacheHeaders(): Promise<Record<string, string>> {
  try {
    const { getSettings, truthy } = await import('./settings');
    return truthy((await getSettings()).cache_enable, false) ? PUBLIC_CACHE_HEADERS : {};
  } catch {
    return {};
  }
}

export function ok<T>(data: T, message = 'ok', status = 200, headers?: Record<string, string>) {
  return NextResponse.json({ code: 200, message, data }, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

export function fail(error: unknown) {
  const headers = { 'Cache-Control': 'no-store' };
  if (error instanceof ApiError) {
    if ([403,429].includes(error.status)) console.warn('[api] rejected', error.status);
    return NextResponse.json({ code: error.status, message: error.message, data: null }, { status: error.status, headers });
  }
  // 畸形 JSON 请求体属于客户端错误，返回 400 而不是 500
  if (error instanceof SyntaxError) {
    return NextResponse.json({ code: 400, message: '请求体不是合法的 JSON', data: null }, { status: 400, headers });
  }
  console.error('[api] 请求处理失败');
  return NextResponse.json({ code: 500, message: '服务器内部错误', data: null }, { status: 500, headers });
}

export async function currentUser(request: NextRequest): Promise<SessionUser | null> {
  // 同名 Cookie 去重：配置 COOKIE_DOMAIN 后，浏览器里可能同时残留旧的 host-only Cookie（htmacg.com）
  // 和新的跨子域 Cookie（.htmacg.com），两者同名，服务端会按顺序收到多个值；逐个校验，取第一个有效会话。
  const candidates: string[] = [];
  const auth = request.headers.get('authorization') || '';
  if (auth.toLowerCase().startsWith('bearer ')) candidates.push(auth.slice(7).trim());
  for (const c of request.cookies.getAll(COOKIE_NAME)) if (c.value) candidates.push(c.value);
  for (const token of candidates.slice(0, 4)) {
    const payload = await verifyToken(token);
    if (!payload) continue;
    const user = await one<SessionUser>(
      `SELECT id, fur_id, username, nickname, avatar, role, admin_role_id, status, token_version
       FROM users WHERE id = ? LIMIT 1`,
      [payload.id],
    );
    if (!user || user.status !== 1 || user.token_version !== payload.tv) continue;
    if (['super', 'admin'].includes(user.role) || user.admin_role_id) {
      user.adminPending = await isAdmin2FAPending(request, user);
    }
    // 在线心跳：60s 节流刷新 last_active_at，供消息中心在线状态判定；失败不影响鉴权
    execute('UPDATE users SET last_active_at=NOW() WHERE id=? AND (last_active_at IS NULL OR last_active_at < NOW() - INTERVAL 60 SECOND)', [user.id]).catch(() => {});
    return user;
  }
  return null;
}

export async function requireUser(request: NextRequest) {
  const user = await currentUser(request);
  if (!user) throw unauthorized();
  return user;
}

export async function limitWrites(action: string, userId: number, max: number) {
  if (!await rateLimit('write:' + action + ':' + userId, max, 60000)) {
    throw new ApiError(429, '操作频繁，请稍后再试', 'rate_limit');
  }
}

export async function requireAdmin(request: NextRequest, perm?: string | string[], opts?: { skip2fa?: boolean }) {
  const user = await requireUser(request);
  if (!['GET','HEAD'].includes(request.method)) await limitWrites('admin',user.id,180);
  if (!(['super', 'admin'].includes(user.role) || user.admin_role_id)) throw forbidden();
  // 后台二步验证：全局开关开启或本人已绑定身份验证器时，会话必须先通过动态码校验
  // （仅个人资料、二步验证自身的状态/绑定接口以 skip2fa 放行，供后台前端引导绑定或验证）
  if (!['super', 'admin'].includes(user.role) && !await one('SELECT id FROM admin_roles WHERE id=? AND status=1', [user.admin_role_id])) throw forbidden();
  if (!opts?.skip2fa && user.adminPending) throw new ApiError(428, '需要完成二步验证', 'two_factor_required');
  // 功能级权限：自定义 admin_role 按 permissions 校验；overview 为所有后台角色基线
  if (perm && perm !== 'overview' && !(await hasPerm(user, perm))) throw forbidden('当前角色无该操作权限');
  return user;
}

/** 权限别名：兼容历史角色的粗粒度权限码，展开为细粒度动作，避免「content:view 拿到 content 全部权限」 */
const PERM_GRANT_ALIASES: Record<string, string[]> = {
  'admin:*': ['*'],
  'admin': ['*'],
  'content:messages': ['comment:view', 'comment:edit'],
  'audit:*': ['log:view'],
  'audit:view': ['log:view'],
  'system:*': ['log:view', 'cache:view'],
  'system:logs': ['log:view'],
  'system:cache': ['cache:view', 'cache:edit'],
  'cache:*': ['cache:view', 'cache:edit'],
  'app:*': ['cache:view', 'cache:edit'],
  'rule:*': ['comment:*', 'report:*', 'bottle:*'],
  'notification:*': ['notify:*'],
  'security:*': ['log:view', 'setting:view'],
};

/** 把数据库里的 permissions 归一化成权限码数组：兼容 JSON 数组 / JSON 字符串 / 对象映射 */
export function normalizePermissionList(raw: unknown): string[] {
  let value: unknown = raw;
  for (let i = 0; i < 2 && typeof value === 'string'; i++) {
    const textValue = value.trim();
    if (!textValue) return [];
    try { value = JSON.parse(textValue); } catch { return textValue.split(',').map((x) => x.trim()).filter(Boolean); }
  }
  if (Array.isArray(value)) {
    return value.filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter(Boolean);
  }
  if (value && typeof value === 'object') {
    const out: string[] = [];
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      const name = key.trim();
      if (!name || val === false || val === null || val === undefined || val === 0) continue;
      if (Array.isArray(val)) {
        for (const item of val) if (typeof item === 'string' && item.trim()) out.push(item.trim() === '*' ? `${name}:*` : `${name}:${item.trim()}`);
      } else if (typeof val === 'string' && val.trim()) {
        out.push(val.trim() === '*' ? `${name}:*` : `${name}:${val.trim()}`);
      } else {
        out.push(name);
      }
    }
    return out;
  }
  return [];
}

/** 展开单条授权（含别名与裸模块名兼容）；返回如 content:* / content:view 等有效授权 */
function expandGrant(raw: string): string[] {
  const grant = raw.trim();
  if (!grant) return [];
  if (grant === '*') return ['*'];
  if (PERM_GRANT_ALIASES[grant]) return PERM_GRANT_ALIASES[grant];
  if (grant.startsWith('notification:')) return [`notify:${grant.slice('notification:'.length)}`];
  if (grant.startsWith('audit:')) return ['log:view'];
  if (grant.startsWith('security:')) return ['log:view', 'setting:view'];
  // 裸模块名（如 content）兼容为模块全权
  if (!grant.includes(':')) return [`${grant}:*`];
  return [grant];
}

/** 动作授权层级：edit/delete/review/ban 隐含 view；view 不授予任何写权限 */
function grantCovers(requested: string, grant: string): boolean {
  if (grant === '*') return true;
  if (requested === grant) return true;
  const req = requested.includes(':') ? requested : `${requested}:view`;
  const [reqModule, reqAction = 'view'] = req.split(':');
  const [grantModule, grantAction = '*'] = grant.split(':');
  if (grantModule !== reqModule) return false;
  if (grantAction === '*') return true;
  if (grantAction === reqAction) return true;
  if (reqAction === 'view' && ['edit', 'delete', 'review', 'ban', 'create'].includes(grantAction)) return true;
  return false;
}

/** 功能级权限判断（与 requireAdmin 同口径）：super/admin 直通；自定义 admin_role 按细粒度权限码匹配。
 *  支持传入数组（任一命中）；旧调用点传人模块名时按该模块的 view 权限判断。 */
export async function hasPerm(user: SessionUser | null, perm: string | string[]): Promise<boolean> {
  if (!user || user.adminPending) return false;
  if (['super', 'admin'].includes(user.role)) return true;
  if (!user.admin_role_id) return false;
  const role = await one<{ permissions: unknown }>('SELECT permissions FROM admin_roles WHERE id=? AND status=1', [user.admin_role_id]);
  const granted = normalizePermissionList(role?.permissions).flatMap(expandGrant);
  if (granted.includes('*')) return true;
  const wanted = (Array.isArray(perm) ? perm : [perm]).map((x) => (x.includes(':') ? x : `${x}:view`));
  return wanted.some((req) => granted.some((grant) => grantCovers(req, grant)));
}

export async function menuPermissions(user: SessionUser, modules: string[]) {
  const actions = ['review', 'edit', 'delete'];
  if (user.adminPending) return { permissions: [], contentActions: [] };
  if (['super', 'admin'].includes(user.role)) return { permissions: ['*'], contentActions: actions };
  const role = await one<{ permissions: unknown }>('SELECT permissions FROM admin_roles WHERE id=? AND status=1', [user.admin_role_id]);
  const grants = normalizePermissionList(role?.permissions).flatMap(expandGrant);
  return {
    permissions: [...new Set(['overview', ...modules.filter(m => grants.some(g => grantCovers(m + ':view', g)))])],
    contentActions: actions.filter(action => grants.some(g => grantCovers('content:' + action, g))),
  };
}

export async function requireSuper(request: NextRequest) {
  const user = await requireAdmin(request);
  if (user.role !== 'super') throw forbidden('仅超级管理员可操作');
  return user;
}

export function pageParams(url: URL, defaultLimit = 12) {
  const n = Number(url.searchParams.get('page') || 1);
  const size = Number(url.searchParams.get('limit') || defaultLimit);
  const page = Number.isSafeInteger(n) && n > 0 && n <= Number.MAX_SAFE_INTEGER / 50 ? n : 1;
  const limit = Number.isSafeInteger(size) ? Math.min(50,Math.max(1,size)) : defaultLimit;
  return { page, limit, offset: (page - 1) * limit };
}

/** 仅当明确处于可信反代/CDN 后（TRUST_PROXY=1）且 socket 对端在 TRUSTED_PROXY_CIDRS（默认回环）内才信转发头；
 *  直连部署用运行时注入的 socket 真实 IP，忽略客户端伪造的 XFF */
export function clientIp(request: NextRequest) {
  return pickClientIp((name) => request.headers.get(name), {
    trustProxy: process.env.TRUST_PROXY === '1',
    trustedProxies: process.env.TRUSTED_PROXY_CIDRS,
    cdnHeader: process.env.CDN_IP_HEADER,
  });
}

/** 登录和回调优先使用部署配置的站点地址。 */
export function requestOrigin(request: NextRequest) {
  if (process.env.SITE_URL) return new URL(process.env.SITE_URL).origin;
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || request.nextUrl.host;
  const proto = (request.headers.get('x-forwarded-proto') || request.nextUrl.protocol.replace(':', '') || 'http').split(',')[0].trim();
  return `${proto}://${host}`;
}
