import { query, one } from '@/lib/db';

/** 消息中心重建（基线：F:\art-design-pro-3.0.2\public-rebuild 旧版 chat.js / chat/index.vue）共享口径 */

// 撤回时限：发送后 2 分钟内可撤回（与旧版一致）
export const RECALL_LIMIT_MS = 2 * 60 * 1000;
// 语音最长 10 分钟（旧版 VOICE_MAX_SECONDS）
export const VOICE_MAX_SECONDS = 600;
// 在线判定：5 分钟内有活跃心跳（users.last_active_at 由 currentUser 节流刷新）
export const ONLINE_WINDOW_MS = 5 * 60 * 1000;

/** 消息摘要（引用快照 / 会话列表预览）：媒体与撤回不暴露原始内容 */
export function msgPreview(m: any): string {
  if (!m) return '';
  if (m.status === 'recalled') return '消息已撤回';
  if (m.msg_type === 'image') return Number(m.voice_ttl_ms) > 0 ? '[图片]' : '[图片已过期]';
  if (m.msg_type === 'voice') return Number(m.voice_ttl_ms) > 0 ? '[语音]' : '[语音已过期]';
  return String(m.content || '').slice(0, 120);
}

/** 下发前装饰：引用快照解析为 quote 对象 */
export function decorateMsg(m: any) {
  if (!m) return m;
  if ((m.msg_type === 'voice' || m.msg_type === 'image') && !(Number(m.voice_ttl_ms) > 0)) {
    m.media_url = null;
    m.duration = 0;
    m.content = '';
  }
  if (m.quote_snapshot) {
    try { m.quote = JSON.parse(m.quote_snapshot); } catch { m.quote = null; }
    delete m.quote_snapshot;
  }
  return m;
}

/** 是否互为关注（新版 follows 以 target_type/target_id 存储）；读库失败按已互关放行，避免误伤 */
export async function isMutualFollow(a: number, b: number): Promise<boolean> {
  try {
    const rows = await query<any>(
      `SELECT follower_id FROM follows
       WHERE target_type='user' AND ((follower_id=? AND target_id=?) OR (follower_id=? AND target_id=?)) LIMIT 2`,
      [a, b, b, a],
    );
    return rows.length >= 2;
  } catch { return true; }
}

/** 单聊且双方非互关 → 临时对话（仅文字）；群聊恒 false */
export async function isTempConversation(convId: number, myId: number): Promise<boolean> {
  const conv = await one<any>('SELECT type FROM conversations WHERE id=?', [convId]);
  if (!conv || conv.type !== 'direct') return false;
  const peer = await one<any>('SELECT user_id FROM conversation_members WHERE conversation_id=? AND user_id<>? LIMIT 1', [convId, myId]);
  if (!peer) return false;
  return !(await isMutualFollow(myId, Number(peer.user_id)));
}

/** 批量标记会话列表 temp（一次查询覆盖全部单聊，避免 N+1） */
export async function markTemp(list: any[], myId: number) {
  for (const c of list) c.temp = 0;
  const singles = list.filter((c) => c.type === 'direct' && c.other && Number(c.other.id));
  if (!singles.length) return;
  const peerIds = [...new Set(singles.map((c) => Number(c.other.id)))];
  const ph = peerIds.map(() => '?').join(',');
  let rel: any[] = [];
  try {
    rel = await query<any>(
      `SELECT follower_id, target_id FROM follows
       WHERE target_type='user' AND ((follower_id=? AND target_id IN (${ph})) OR (target_id=? AND follower_id IN (${ph})))`,
      [myId, ...peerIds, myId, ...peerIds],
    );
  } catch { return; }
  const iFollow = new Set<number>();
  const followsMe = new Set<number>();
  for (const r of rel) {
    if (Number(r.follower_id) === Number(myId)) iFollow.add(Number(r.target_id));
    if (Number(r.target_id) === Number(myId)) followsMe.add(Number(r.follower_id));
  }
  for (const c of singles) {
    const pid = Number(c.other.id);
    c.temp = iFollow.has(pid) && followsMe.has(pid) ? 0 : 1;
  }
}

/** 当前用户「本地删除（仅本人不可见）」的消息 id 集合 */
export async function hiddenIds(userId: number): Promise<Set<number>> {
  try {
    const rows = await query<any>('SELECT message_id FROM chat_message_hides WHERE user_id=?', [userId]);
    return new Set(rows.map((r) => Number(r.message_id)));
  } catch { return new Set(); }
}

/** 排除已隐藏消息的 SQL 片段（空集合返回空串） */
export function excludeHidden(set: Set<number>, alias = 'x'): { sql: string; params: number[] } {
  if (!set.size) return { sql: '', params: [] };
  const ph = [...set].map(() => '?').join(',');
  return { sql: ` AND ${alias}.id NOT IN (${ph})`, params: [...set] };
}

/** 双方是否存在拉黑关系（任一方向） */
export async function isBlockedPair(a: number, b: number): Promise<boolean> {
  try {
    const r = await one('SELECT 1 FROM user_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?) LIMIT 1', [a, b, b, a]);
    return !!r;
  } catch { return false; }
}

/** 在线判定 */
export function isOnlineAt(lastActive: string | Date | null | undefined): boolean {
  if (!lastActive) return false;
  const t = new Date(lastActive).getTime();
  const age = Date.now() - t;
  return age >= 0 && age < ONLINE_WINDOW_MS;
}