import type { NextRequest } from 'next/server';
import { audit } from '@/lib/audit';
import { query } from '@/lib/db';
import { requireAdmin, ok, fail } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const admin = await requireAdmin(request, 'message:view');
    await audit(request, admin.id, 'messages.read');
    // 私信记录监控：仅返回最新 50 条（会话元数据见 /admin/conversations）
    const rows = await query<any>(`SELECT m.id, m.conversation_id, m.content, m.msg_type, m.mentions, m.created_at,
      su.id sender_id, su.nickname sender_nickname, su.avatar sender_avatar,
      ru.id receiver_id, ru.nickname receiver_nickname, ru.avatar receiver_avatar
      FROM messages m
      JOIN users su ON su.id=m.sender_id
      LEFT JOIN conversation_members cm ON cm.conversation_id=m.conversation_id AND cm.user_id<>m.sender_id
      LEFT JOIN users ru ON ru.id=cm.user_id
      ORDER BY m.id DESC LIMIT 50`);
    return ok({ items: rows });
  } catch (error) { return fail(error); }
}
