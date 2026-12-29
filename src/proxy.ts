import { NextResponse, type NextRequest } from 'next/server';
import { csrfCookie, validCsrf } from '@/lib/csrf';

export function proxy(request: NextRequest) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return NextResponse.next();
  // 开放接口只接受独立 API 凭证，不使用浏览器会话。
  if (/^\/api\/open\/v1\/contents(?:\/[\w-]+)?\/?$/.test(request.nextUrl.pathname)) return NextResponse.next();
  const site = process.env.SITE_URL || (process.env.NODE_ENV === 'development' ? request.nextUrl.origin : '');
  if (!validCsrf(site, request.headers.get('origin'), request.cookies.get(csrfCookie)?.value, request.headers.get('x-csrf-token'))) {
    return NextResponse.json({ code: 403, message: '请求来源或验证令牌无效', data: null },
      { status: 403, headers: { 'Cache-Control': 'no-store' } });
  }
  return NextResponse.next();
}

export const config = { matcher: '/api/:path*' };
