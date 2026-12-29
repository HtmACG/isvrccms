import type { NextRequest } from 'next/server';
import { execute, one } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';
import { RECALL_LIMIT_MS } from '@/lib/chat';

export const dynamic = 'force-dynamic';

/** 撤回消息（旧版口径）：仅发送者本人、发送后 2 分钟内；撤回后内容/媒体清空 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const { id } = await params;
    const messageId = Number(id);
    const msg = await one<any>('SELECT * FROM messages WHERE id=?', [messageId]);
    if (!msg) throw new ApiError(404, '消息不存在', 'not_found');
    if (Number(msg.sender_id) !== Number(viewer.id)) throw new ApiError(403, '只能撤回自己发送的消息', 'forbidden');
    if (msg.status === 'recalled') throw new ApiError(400, '消息已撤回', 'bad_request');
    if (Date.now() - new Date(msg.created_at).getTime() > RECALL_LIMIT_MS) throw new ApiError(400, '发送超过 2 分钟的消息不能撤回', 'bad_request');
    await execute("UPDATE messages SET status='recalled', content='', media_url=NULL WHERE id=? AND status<>'recalled'", [messageId]);
    return ok({ id: messageId, status: 'recalled' }, '已撤回');
  } catch (error) { return fail(error); }
}