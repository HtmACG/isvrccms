import { query, one } from '@/lib/db';
import { fail, ok } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** 小黑屋：公开公示被封禁账号，仅返回公开字段与封禁信息，不泄露邮箱/手机号等隐私 */
export async function GET() {
  try {
    const items = await query<any>(
      'SELECT id, fur_id, nickname, avatar, ban_reason, banned_at, ban_until FROM users WHERE status=2 ORDER BY banned_at DESC, id DESC LIMIT 100',
    );
    const total = await one<{ c: number }>('SELECT COUNT(*) c FROM users WHERE status=2');
    return ok({ items, total: total?.c || 0 });
  } catch (error) { return fail(error); }
}