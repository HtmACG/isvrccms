import { NextResponse } from 'next/server';
import { COOKIE_NAME, cookieOptions } from '@/lib/auth';
import { clearAdmin2FA } from '@/lib/admin-2fa';

export async function POST() {
  const response = NextResponse.json({ code: 200, message: 'ok', data: null });
  const opts = cookieOptions();
  // 退出登录时同步清除后台二步验证会话凭证
  clearAdmin2FA(response);
  // 同时清掉跨子域 Cookie（COOKIE_DOMAIN）与历史遗留的 host-only Cookie：ResponseCookies 同名只保留最后一个，
  // 所以这里直接追加两条 Set-Cookie，避免旧 Cookie 残留导致退出后仍处于登录态
  const base = `${COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${opts.secure ? '; Secure' : ''}`;
  if (opts.domain) response.headers.append('Set-Cookie', `${base}; Domain=${opts.domain}`);
  response.headers.append('Set-Cookie', base);
  return response;
}