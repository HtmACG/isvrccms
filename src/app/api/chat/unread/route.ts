import type { NextRequest } from 'next/server';
import { one } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** 私信未读总数（消息中心与私信合并后的统一徽标口径）：
 *  所有会话中「对方发送 且 id 大于我的最后已读位置」的消息数 */
export async function GET(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const row = await one<{ c: number }>(
      `SELECT COUNT(*) c FROM messages x
       JOIN conversation_members m ON m.conversation_id=x.conversation_id AND m.user_id=?
       WHERE x.status='sent' AND NOT EXISTS (SELECT 1 FROM chat_message_hides h WHERE h.user_id=m.user_id AND h.message_id=x.id) AND x.sender_id<>? AND x.id > COALESCE(m.last_read_message_id,0)`,
      [viewer.id, viewer.id],
    );
    return ok({ unread: row?.c || 0 });
  } catch (error) { return fail(error); }
}