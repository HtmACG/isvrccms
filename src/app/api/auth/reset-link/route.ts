import type { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { execute, one } from '@/lib/db';
import { ApiError, fail, ok } from '@/lib/http';
import { getSettings } from '@/lib/settings';
import { assertPasswordPolicy } from '@/lib/password';

export const dynamic = 'force-dynamic';

/** 校验重置链接是否有效（改密页加载时预检） */
export async function GET(request: NextRequest) {
  try {
    const token = String(request.nextUrl.searchParams.get('token') || '');
    const row = await one<{ email: string }>('SELECT email FROM password_resets WHERE token=? AND used=0 AND expires_at > NOW() LIMIT 1', [token]);
    if (!row) throw new ApiError(400, '重置链接无效或已过期，请重新申请', 'bad_request');
    const masked = row.email.replace(/^(.{2}).*(@.*)$/, '$1***$2');
    return ok({ valid: true, email: masked });
  } catch (error) { return fail(error); }
}

/** 通过重置链接设置新密码（一次性令牌） */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const token = String(body.token || '');
    const row = await one<{ id: number; user_id: number }>('SELECT id,user_id FROM password_resets WHERE token=? AND used=0 AND expires_at > NOW() LIMIT 1', [token]);
    if (!row) throw new ApiError(400, '重置链接无效或已过期，请重新申请', 'bad_request');
    const password = String(body.password || '');
    assertPasswordPolicy(password, await getSettings(), '新密码');
    await execute('UPDATE users SET password=?, token_version=token_version+1 WHERE id=?', [await bcrypt.hash(password, 10), row.user_id]);
    await execute('UPDATE password_resets SET used=1 WHERE id=?', [row.id]);
    return ok(null, '密码已重置，请重新登录');
  } catch (error) { return fail(error); }
}