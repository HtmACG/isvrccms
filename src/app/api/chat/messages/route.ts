import { auditWrite } from '@/lib/audit';
import { voiceTTL, voiceCutoff } from '@/lib/voice';
import type { NextRequest } from 'next/server';
import type { ResultSetHeader } from 'mysql2/promise';
import { query, execute, one, withTransaction } from '@/lib/db';
import { limitWrites, currentUser, fail, ok, ApiError } from '@/lib/http';
import { notify } from '@/lib/audit';
import { moderate } from '@/lib/sensitive';
import { decorateMsg, isBlockedPair, isTempConversation, msgPreview, VOICE_MAX_SECONDS } from '@/lib/chat';

export const dynamic = 'force-dynamic';

const MSG_TYPES = new Set(['text', 'image', 'voice']);

export async function GET(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const url = new URL(request.url);
    const conversationId = Number(url.searchParams.get('conversationId') || 0);
    const member = await one('SELECT id FROM conversation_members WHERE conversation_id=? AND user_id=?', [conversationId, viewer.id]);
    if (!member) throw new ApiError(403, '没有权限', 'forbidden');
    const before = Number(url.searchParams.get('before') || 0);
    const after = Number(url.searchParams.get('after') || 0);
    const forward = url.searchParams.has('after');
    if ((forward && url.searchParams.has('before')) || ![after,before].every(n => Number.isSafeInteger(n) && n >= 0)) throw new ApiError(400, '游标无效');
    // MySQL 5.7 在选择消息正文时偏向旧的时间索引，按会话、状态和 id 翻页可直接倒序取 50 条。
    const rows = await query<any>(
      `SELECT m.*,${voiceTTL},u.nickname,u.avatar FROM messages m USE INDEX (idx_messages_visible)
       LEFT JOIN users u ON u.id=m.sender_id
       WHERE m.conversation_id=? AND ${forward ? 'm.id>?' : '(?=0 OR m.id<?)'} AND m.status='sent'
       AND NOT EXISTS (SELECT 1 FROM chat_message_hides h WHERE h.user_id=? AND h.message_id=m.id)
       ORDER BY m.id ${forward ? 'ASC' : 'DESC'} LIMIT 50`,
      forward ? [conversationId,after,viewer.id] : [conversationId,before,before,viewer.id]);
    return ok((forward ? rows : rows.reverse()).map(decorateMsg));
  } catch (error) { return fail(error); }
}

export async function PATCH(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录');
    const { conversationId, messageId } = await request.json();
    if (![conversationId,messageId].every(v => Number.isSafeInteger(v) && v > 0)) throw new ApiError(400, '消息编号无效');
    const result = await execute(
      `UPDATE conversation_members cm JOIN messages m ON m.conversation_id=cm.conversation_id
       LEFT JOIN chat_message_hides h ON h.user_id=cm.user_id AND h.message_id=m.id
       LEFT JOIN notifications n ON n.user_id=cm.user_id AND n.is_read=0 AND n.category='message'
         AND n.link=CONCAT('/chat?conv=',cm.conversation_id)
         AND NOT EXISTS (SELECT 1 FROM messages newer WHERE newer.conversation_id=cm.conversation_id
           AND newer.id>m.id AND newer.status='sent' AND newer.sender_id<>cm.user_id
           AND NOT EXISTS (SELECT 1 FROM chat_message_hides hidden WHERE hidden.message_id=newer.id AND hidden.user_id=cm.user_id))
       SET n.is_read=1, cm.last_read_message_id=GREATEST(COALESCE(cm.last_read_message_id,0),m.id)
       WHERE cm.user_id=? AND cm.conversation_id=? AND m.id=? AND m.status='sent' AND h.id IS NULL`,
      [viewer.id,conversationId,messageId]);
    if (!result.affectedRows) throw new ApiError(403,'消息不可见');
    return ok(null);
  } catch (error) { return fail(error); }
}

export async function POST(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    await limitWrites('chat/messages',viewer.id,90);
    const body = await request.json();
    const conversationId = Number(body.conversationId || 0);
    const member = await one('SELECT id FROM conversation_members WHERE conversation_id=? AND user_id=?', [conversationId, viewer.id]);
    if (!member) throw new ApiError(403, '没有权限', 'forbidden');

    const type = String(body.msgType || 'text');
    if (!MSG_TYPES.has(type)) throw new ApiError(400, '不支持的消息类型', 'bad_request');

    // 「限制陌生人私信」对已存在的会话同样生效：对方开启后，非其关注的人不能再发新消息
    const conv = await one<any>('SELECT type FROM conversations WHERE id=?', [conversationId]);
    let peerId = 0;
    let peerNotify = 1;
    if (conv?.type === 'direct') {
      const other = await one<any>(
        'SELECT u.id, u.limit_stranger_dm, u.notify_message FROM conversation_members cm JOIN users u ON u.id=cm.user_id WHERE cm.conversation_id=? AND cm.user_id<>? LIMIT 1',
        [conversationId, viewer.id],
      );
      peerId = Number(other?.id || 0);
      peerNotify = Number(other?.notify_message ?? 1);
      if (other?.limit_stranger_dm) {
        const allowed = await one("SELECT 1 FROM follows WHERE follower_id=? AND target_type='user' AND target_id=?", [other.id, viewer.id]);
        if (!allowed) throw new ApiError(403, '对方已开启陌生人私信限制', 'forbidden');
      }
      // 拉黑关系（任一方向）禁止继续发言
      if (peerId && await isBlockedPair(viewer.id, peerId)) throw new ApiError(403, '存在拉黑关系，无法发送消息', 'forbidden');
    }

    const content = String(body.content || '').trim();
    let mediaUrl: string | null = null;
    let duration = 0;
    if (type === 'text') {
      if (!content || content.length > 2000) throw new ApiError(400, '消息不能为空', 'bad_request');
    } else {
      mediaUrl = String(body.mediaUrl || content || '').trim();
      if (!mediaUrl) throw new ApiError(400, '媒体消息缺少文件地址', 'bad_request');
      if (type === 'voice') {
        duration = Math.round(Number(body.duration || 0));
        if (!Number.isFinite(duration) || duration < 0 || duration > VOICE_MAX_SECONDS) throw new ApiError(400, '语音时长不合法', 'bad_request');
      }
    }

    // 临时对话（单聊非互关）仅允许纯文字：图片/语音/表情包服务端强校验
    const hasEmojiToken = /\[emoji:\d+\]/.test(content);
    if (type !== 'text' || hasEmojiToken) {
      if (await isTempConversation(conversationId, viewer.id)) {
        throw new ApiError(403, type !== 'text' ? '当前为临时对话，仅支持发送文字消息' : '当前为临时对话，暂不支持发送表情包', 'forbidden');
      }
    }

    // 引用：同会话且未撤回，落发送时快照
    let quoteId: number | null = null;
    let quoteSnapshot: string | null = null;
    if (body.quoteId !== undefined && body.quoteId !== null && body.quoteId !== '') {
      const qid = Number(body.quoteId);
      const q = await one<any>(
        `SELECT ${voiceTTL}, m.id, m.msg_type, m.status, m.content, u.nickname FROM messages m LEFT JOIN users u ON u.id=m.sender_id WHERE m.id=? AND m.conversation_id=?`,
        [qid, conversationId],
      );
      if (!q) throw new ApiError(404, '被引用的消息不存在', 'not_found');
      if (q.status === 'recalled') throw new ApiError(400, '被引用的消息已撤回，无法引用', 'bad_request');
      quoteId = qid;
      quoteSnapshot = JSON.stringify({ id: qid, sender_name: q.nickname || '用户', msg_type: q.msg_type || 'text', content: msgPreview(q) });
    }

    // 敏感词（仅文本；媒体消息无可检文本）：reject 模式由 moderate 直接抛错，replace 模式返回替换后文本
    let text = type === 'text' ? content : '';
    if (text) text = (await moderate(text)).text;

    // @提及：校验用户存在后落库并通知（表情包以 [emoji:N] 文本令牌存储，前端渲染为图片）
    const rawMentions = Array.isArray(body.mentions) ? body.mentions.slice(0, 10) : [];
    const mentions: { id: number; nickname: string }[] = [];
    for (const m of rawMentions) {
      const uid = Number(m?.id || 0);
      if (!uid || uid === viewer.id || mentions.some((x) => x.id === uid)) continue;
      const target = await one<any>('SELECT u.id,u.nickname FROM users u JOIN conversation_members cm ON cm.user_id=u.id WHERE u.id=? AND u.status=1 AND cm.conversation_id=?', [uid,conversationId]);
      if (target && text.includes(`@${target.nickname}`)) mentions.push({ id: target.id, nickname: target.nickname });
    }

    const result = await withTransaction(async conn => {
      if (mediaUrl) {
        const [media] = await conn.query<any[]>(`SELECT id FROM media_files WHERE user_id=? AND storage_driver='chat' AND url=? AND kind=?
          AND created_at>${voiceCutoff} FOR UPDATE`,
          [viewer.id,mediaUrl,type === 'voice' ? 'audio' : 'image']);
        if (media.length && type === 'voice') {
          const [sent] = await conn.query<any[]>('SELECT id FROM messages WHERE media_url=? LIMIT 1 FOR UPDATE',[mediaUrl]);
          if (sent.length) throw new ApiError(400,'请重新录制语音');
        }
        if (!media.length) throw new ApiError(403, type === 'voice' ? '语音已过期，请重新录制' : '图片已过期，请重新上传');
      }
      const [inserted] = await conn.execute<ResultSetHeader>(
        'INSERT INTO messages (conversation_id,sender_id,content,msg_type,media_url,duration,quote_id,quote_snapshot,mentions) VALUES (?,?,?,?,?,?,?,?,?)',
        [conversationId,viewer.id,text,type,mediaUrl,duration,quoteId,quoteSnapshot,mentions.length ? JSON.stringify(mentions) : null],
      );
      await conn.execute('UPDATE conversations SET updated_at=NOW(),last_message_id=GREATEST(COALESCE(last_message_id,0),?) WHERE id=?',[inserted.insertId,conversationId]);
      return inserted;
    });
    for (const m of mentions) {
      await notify({ userId: m.id, actorId: viewer.id, category: 'message', title: `${viewer.nickname} 在私信中提到了你`, content: '有新的私信', link: `/chat?conv=${conversationId}` });
    }
    // 私信提醒（旧版 notifyPrivateMessage 口径）：尊重对方 notify_message 设置；同会话只保留一条未读提醒；失败不影响发送
    if (peerId && peerNotify) {
      try {
        const dup = await one("SELECT id FROM notifications WHERE user_id=? AND category='message' AND is_read=0 AND link=?", [peerId, `/chat?conv=${conversationId}`]);
        if (!dup) {
          await notify({ userId: peerId, actorId: viewer.id, category: 'message', title: `${viewer.nickname} 给你发了私信`, content: '有新的私信', link: `/chat?conv=${conversationId}` });
        }
      } catch { /* 提醒失败绝不影响消息发送 */ }
    }
    const row = await one<any>(`SELECT m.*, ${voiceTTL}, u.nickname, u.avatar FROM messages m JOIN users u ON u.id=m.sender_id WHERE m.id=?`, [result.insertId]);
    await auditWrite(request,viewer.id,'message.send','message',row.id);
    return ok(decorateMsg(row), 'ok', 201);
  } catch (error) { return fail(error); }
}