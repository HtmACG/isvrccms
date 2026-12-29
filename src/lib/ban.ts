import { execute } from '@/lib/db';

/** 封禁状态检查：限期封禁到期自动解封；可通行返回 null，否则返回拒绝文案 */
export async function banBlockMessage(user: any): Promise<string | null> {
  if (!user || user.status !== 2) return null;
  if (user.ban_until && new Date(user.ban_until).getTime() <= Date.now()) {
    await execute('UPDATE users SET status=1, ban_reason=NULL, banned_at=NULL, ban_until=NULL WHERE id=?', [user.id]);
    user.status = 1;
    return null;
  }
  const until = user.ban_until ? new Date(user.ban_until) : null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return until
    ? `账号已被封禁，将于 ${until.getFullYear()}-${pad(until.getMonth() + 1)}-${pad(until.getDate())} ${pad(until.getHours())}:${pad(until.getMinutes())} 解封`
    : '账号已被永久封禁，如有异议请联系管理员';
}