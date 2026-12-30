import { auditWrite } from '@/lib/audit';
import type { NextRequest } from 'next/server';
import { execute, one, query } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** 删除消息（旧版口径）：自己的消息物理删除（双方不可见）；对方的消息仅本地删除（chat_message_hides） */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const { id } = await params;
    const msg = await one<any>('SELECT id, conversation_id, sender_id FROM messages WHERE id=?', [Number(id)]);
    if (!msg) throw new ApiError(404, '消息不存在', 'not_found');
    const member = await one('SELECT id FROM conversation_members WHERE conversation_id=? AND user_id=?', [msg.conversation_id, viewer.id]);
    if (!member) throw new ApiError(403, '无权操作该会话的消息', 'forbidden');
    if (Number(msg.sender_id) === Number(viewer.id)) {
      await execute('DELETE FROM messages WHERE id=?', [msg.id]);
      const last = await query<any>('SELECT id FROM messages WHERE conversation_id=? ORDER BY id DESC LIMIT 1', [msg.conversation_id]);
      await execute('UPDATE conversations SET last_message_id=? WHERE id=?', [last[0]?.id || null, msg.conversation_id]);
      await auditWrite(request,viewer.id,'message.delete','message',msg.id);
      return ok(null, '已删除');
    }
    await execute('INSERT INTO chat_message_hides (user_id, message_id) VALUES (?,?) ON DUPLICATE KEY UPDATE message_id=VALUES(message_id)', [viewer.id, msg.id]);
    return ok(null, '已删除（仅自己不可见）');
  } catch (error) { return fail(error); }
}