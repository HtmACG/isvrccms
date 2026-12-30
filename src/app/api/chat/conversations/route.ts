import { voiceTTL } from '@/lib/voice';
import type { NextRequest } from 'next/server';
import { query, one, execute } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';
import { decorateMsg, excludeHidden, hiddenIds, isOnlineAt, markTemp, msgPreview } from '@/lib/chat';

export const dynamic = 'force-dynamic';

/** 会话列表（旧版口径）：对方信息批量补充、在线状态、临时对话标记、本地删除回退预览 */
export async function GET(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const hidden = await hiddenIds(viewer.id);
    const ex = excludeHidden(hidden);
    const rows = await query<any>(
      `SELECT c.*, m.last_read_message_id,
        (SELECT COUNT(*) FROM messages x WHERE x.status='sent' AND x.conversation_id=c.id${ex.sql}) message_count,
        (SELECT COUNT(*) FROM messages x WHERE x.status='sent' AND x.conversation_id=c.id AND x.sender_id<>? AND x.id > COALESCE(m.last_read_message_id,0)${ex.sql}) unread
       FROM conversations c JOIN conversation_members m ON m.conversation_id=c.id AND m.user_id=?
       ORDER BY c.updated_at DESC`,
      [...ex.params, viewer.id, ...ex.params, viewer.id],
    );
    if (!rows.length) return ok([]);

    // 批量补充单聊对方（含在线心跳），替代逐会话 N+1
    const ids = rows.map((r) => r.id);
    const ph = ids.map(() => '?').join(',');
    const peers = await query<any>(
      `SELECT cm.conversation_id, u.id, u.username, u.nickname, u.avatar, u.last_active_at, u.role,
        (SELECT COUNT(*) FROM cert_applications ca WHERE ca.user_id=u.id AND ca.status='approved')>0 AS certified
       FROM conversation_members cm JOIN users u ON u.id=cm.user_id
       WHERE cm.user_id<>? AND cm.conversation_id IN (${ph})`,
      [viewer.id, ...ids],
    );
    const peerByConv = new Map(peers.map((p) => [Number(p.conversation_id), p]));

    // 批量取最后一条消息；若已被本人本地删除则回退最近一条未隐藏消息
    const lastIds = rows.map((r) => r.last_message_id).filter(Boolean);
    const lastById = new Map<number, any>();
    if (lastIds.length) {
      const lph = lastIds.map(() => '?').join(',');
      const lasts = await query<any>(`SELECT m.*, ${voiceTTL} FROM messages m WHERE id IN (${lph})`, lastIds);
      for (const m of lasts) lastById.set(Number(m.id), m);
    }
    for (const conv of rows) {
      const peer = peerByConv.get(Number(conv.id)) || null;
      conv.other = peer ? { id: peer.id, username: peer.username, nickname: peer.nickname, avatar: peer.avatar, online: isOnlineAt(peer.last_active_at), role: peer.role, certified: peer.certified } : null;
      // 旧版 peer.title 口径：身份头衔条（站长/管理员/创作者），配色由前台令牌决定
      conv.peer_title = peer ? (peer.role === 'super' ? '站长' : peer.role === 'admin' ? '管理员' : (peer.role === 'creator' || peer.certified) ? '创作者' : null) : null;
      let last = conv.last_message_id ? lastById.get(Number(conv.last_message_id)) || null : null;
      if (last && (last.status !== 'sent' || hidden.has(Number(last.id)))) {
        const prev = await query<any>(
          `SELECT m.*, ${voiceTTL} FROM messages m WHERE m.status='sent' AND m.conversation_id=?${excludeHidden(hidden, 'm').sql} ORDER BY m.id DESC LIMIT 1`,
          [conv.id, ...ex.params],
        );
        last = prev[0] || null;
      }
      conv.last_message = last ? decorateMsg({ ...last }) : null;
      conv.last_preview = msgPreview(last);
    }
    await markTemp(rows, viewer.id);
    return ok(rows);
  } catch (error) { return fail(error); }
}

export async function POST(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const body = await request.json();
    const otherId = Number(body.userId || 0);
    if (!otherId || otherId === viewer.id) throw new ApiError(400, '请选择聊天对象', 'bad_request');
    // 目标必须真实存在且可用，避免给已注销/封禁/不存在的用户建会话
    const target = await one<any>('SELECT id, limit_stranger_dm FROM users WHERE id=? AND status=1', [otherId]);
    if (!target) throw new ApiError(404, '聊天对象不存在', 'not_found');
    const exists = await query<any>(
      `SELECT c.id FROM conversations c
       JOIN conversation_members a ON a.conversation_id=c.id AND a.user_id=?
       JOIN conversation_members b ON b.conversation_id=c.id AND b.user_id=? LIMIT 1`,
      [viewer.id, otherId],
    );
    if (exists[0]) return ok({ id: exists[0].id });
    // 「限制陌生人私信」：对方开启后，仅其关注的人可发起会话（与设置页文案一致）
    if (target.limit_stranger_dm) {
      const allowed = await one("SELECT 1 FROM follows WHERE follower_id=? AND target_type='user' AND target_id=?", [otherId, viewer.id]);
      if (!allowed) throw new ApiError(403, '对方已开启陌生人私信限制', 'forbidden');
    }
    const result = await execute("INSERT INTO conversations (type) VALUES ('direct')");
    await execute('INSERT INTO conversation_members (conversation_id,user_id) VALUES (?,?),(?,?)', [result.insertId, viewer.id, result.insertId, otherId]);
    return ok({ id: result.insertId }, 'ok', 201);
  } catch (error) { return fail(error); }
}