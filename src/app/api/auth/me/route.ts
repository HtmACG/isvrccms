import type { NextRequest } from 'next/server';
import { currentUser, ok, fail } from '@/lib/http';
import { one } from '@/lib/db';
import { publicUser } from '@/lib/serialize';
import { ensureQqEmailAvatar } from '@/lib/qq-avatar';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const user = await currentUser(request);
    if (!user) return ok(null);
    const full = await ensureQqEmailAvatar(await one<any>('SELECT * FROM users WHERE id=? LIMIT 1', [user.id]));
    const stats = await one<any>(
      `SELECT
        (SELECT COUNT(*) FROM contents WHERE user_id=? AND status='published' AND deleted_at IS NULL) posts,
        (SELECT COUNT(*) FROM comments WHERE user_id=? AND status='visible') replies,
        (SELECT COALESCE(SUM(like_count),0) FROM contents WHERE user_id=? AND deleted_at IS NULL) likes,
        (SELECT COUNT(*) FROM follows WHERE target_type='user' AND target_id=?) followers,
        (SELECT COUNT(*) FROM follows WHERE follower_id=? AND target_type='user') following,
        (SELECT COUNT(*) FROM favorites WHERE user_id=?) favorites,
        (SELECT COUNT(*) FROM cert_applications WHERE user_id=? AND status='approved') certified,
        (SELECT COUNT(*) FROM realname_applications WHERE user_id=? AND status='approved') realname_verified`,
      [user.id, user.id, user.id, user.id, user.id, user.id, user.id, user.id],
    );
    return ok(publicUser({ ...full, stats, certified: stats.certified > 0, realname_verified: stats.realname_verified > 0 }, true));
  } catch (error) { return fail(error); }
}