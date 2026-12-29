import { randomBytes } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { secureCookie } from '@/lib/auth';
import { csrfCookie } from '@/lib/csrf';

export function GET(request: NextRequest) {
  const existing = request.cookies.get(csrfCookie)?.value;
  const token = existing && /^[0-9a-f]{64}$/.test(existing) ? existing : randomBytes(32).toString('hex');
  const response = NextResponse.json({ token }, { headers: { 'Cache-Control': 'private, no-store' } });
  response.cookies.set(csrfCookie, token, { path: '/', httpOnly: true, sameSite: 'strict', secure: secureCookie() });
  return response;
}
