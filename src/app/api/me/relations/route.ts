import type { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** 评论 @ 面板数据：我关注的人 + 我的粉丝（轻量字段，各最多 100） */
export async function GET(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const fields = `u.id, u.fur_id, u.nickname, u.avatar, u.role,
      (SELECT COUNT(*) FROM cert_applications ca WHERE ca.user_id=u.id AND ca.status='approved')>0 certified`;
    const following = await query<any>(
      `SELECT ${fields} FROM follows f JOIN users u ON u.id=f.target_id
       WHERE f.follower_id=? AND f.target_type='user' AND u.status=1 ORDER BY f.id DESC LIMIT 100`,
      [viewer.id],
    );
    const followers = await query<any>(
      `SELECT ${fields} FROM follows f JOIN users u ON u.id=f.follower_id
       WHERE f.target_id=? AND f.target_type='user' AND u.status=1 ORDER BY f.id DESC LIMIT 100`,
      [viewer.id],
    );
    return ok({ following, followers });
  } catch (error) { return fail(error); }
}