import type { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { createHash } from 'node:crypto';
import { resetPassword } from '@/lib/reset-password';
import { one } from '@/lib/db';
import { ApiError, fail, ok } from '@/lib/http';
import { getSettings } from '@/lib/settings';
import { assertPasswordPolicy } from '@/lib/password';

export const dynamic = 'force-dynamic';

/** 通过重置链接设置新密码（一次性令牌） */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const token = createHash('sha256').update(String(body.token || '')).digest('hex');
    const row = await one<{ email: string; user_id: number }>('SELECT email,user_id FROM password_resets WHERE token=? AND used=0 AND expires_at > NOW() LIMIT 1', [token]);
    if (!row) throw new ApiError(400, '重置链接无效或已过期，请重新申请', 'bad_request');
    if (body.check === true) return ok({ valid: true, email: row.email.replace(/^(.?).*(@.*)$/, '$1***$2') });
    const password = String(body.password || '');
    assertPasswordPolicy(password, await getSettings(), '新密码');
    await resetPassword(row.user_id, row.email, await bcrypt.hash(password, 10), { token });
    return ok(null, '密码已重置，请重新登录');
  } catch (error) { return fail(error); }
}