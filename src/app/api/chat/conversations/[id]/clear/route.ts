import type { NextRequest } from 'next/server';
import { execute, one, query } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';
import { excludeHidden, hiddenIds } from '@/lib/chat';

export const dynamic = 'force-dynamic';

/** 清空聊天记录（旧版「清空聊天记录」菜单）：仅本人不可见——把当前可见消息全部写入本地删除表，对方记录不受影响 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const { id } = await params;
    const conversationId = Number(id);
    const member = await one('SELECT id FROM conversation_members WHERE conversation_id=? AND user_id=?', [conversationId, viewer.id]);
    if (!member) throw new ApiError(403, '没有权限', 'forbidden');
    const hidden = await hiddenIds(viewer.id);
    const ex = excludeHidden(hidden);
    const rows = await query<any>(`SELECT x.id FROM messages x WHERE x.conversation_id=?${ex.sql}`, [conversationId, ...ex.params]);
    if (rows.length) {
      const values = rows.map(() => '(?,?)').join(',');
      const params2 = rows.flatMap((r) => [viewer.id, r.id]);
      await execute(`INSERT INTO chat_message_hides (user_id, message_id) VALUES ${values} ON DUPLICATE KEY UPDATE message_id=VALUES(message_id)`, params2);
    }
    return ok({ cleared: rows.length }, '聊天记录已清空');
  } catch (error) { return fail(error); }
}