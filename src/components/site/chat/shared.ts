/**
 * 消息/私信页迁移共享层 —— 旧版 views/forum/chat/index.vue <script> 的
 * 常量与纯函数原样移植（表情包、左滑宽度、语音时长、时间格式、预览清洗、本地开关）。
 */
import type { ReactNode } from 'react';

export interface Conv {
  id: number | string;
  /** 新后端会话行：对方信息在 other，预览在 last_preview，时间在 updated_at */
  other?: { id?: number; username?: string; nickname?: string; avatar?: string | null; online?: boolean } | null;
  last_preview?: string | null;
  last_message?: any;
  unread?: number;
  updated_at?: string | null;
  temp?: number;
  peer_id?: number;
  peer_name?: string;
  peer_avatar?: string | null;
  peer_title?: string | null;
  peer_email?: string | null;
  last_content?: string | null;
  last_time?: string | null;
  last_msg_type?: string | null;
  peer?: { id?: number; online?: boolean; nickname?: string; username?: string } | null;
  online?: boolean;
  [k: string]: any;
}

export interface Msg {
  id: number;
  sender_id: number;
  sender_name: string;
  sender_avatar?: string | null;
  msg_type: string;
  content?: string | null;
  media_url?: string | null;
  duration?: number | null;
  recalled?: number;
  quote?: { id: number; sender_name: string; preview: string } | null;
  created_at: string;
  [k: string]: any;
}

export interface Notice {
  id: number;
  category: string;
  content?: string | null;
  actor_id?: number | null;
  actor_name?: string | null;
  actor_avatar?: string | null;
  target_type?: string | null;
  target_id?: number | null;
  n_cover?: string | null;
  link?: string | null;
  is_read?: number;
  created_at: string;
  [k: string]: any;
}

/** 旧版表情包：4 分包（id/名称与旧版 emojiPacks 逐字一致），资产 public/emojis/{pack}/{id}.png */
export const EMOJI_PACKS: { key: string; name: string; items: { id: string; name: string }[] }[] = [
  {
    key: 'yellow', name: '小黄脸', items: [
      { id: 'xiaoku', name: '笑哭' }, { id: 'weixiao', name: '微笑' }, { id: 'chigua', name: '吃瓜' }, { id: 'doge', name: 'doge' },
      { id: 'daku', name: '大哭' }, { id: 'huaji', name: '滑稽' }, { id: 'ciya', name: '呲牙' }, { id: 'tiaopi', name: '调皮' },
      { id: 'wulian', name: '捂脸' }, { id: 'touxiao', name: '偷笑' }, { id: 'jingya', name: '惊讶' }, { id: 'dai', name: '呆' },
      { id: 'koubi', name: '抠鼻' }, { id: 'daxiao', name: '大笑' }, { id: 'wuyu', name: '无语' }, { id: 'guzhang', name: '鼓掌' },
    ],
  },
  {
    key: 'miao', name: '喵', items: [
      { id: 'kuzai', name: '酷仔' }, { id: 'zanle', name: '赞了' }, { id: 'anzhongguancha', name: '暗中观察' }, { id: 'memeda', name: '么么哒' },
      { id: 'kuku', name: '哭哭' }, { id: 'ele', name: '饿了' }, { id: 'wenhao', name: '问号' }, { id: 'heihei', name: '嘿嘿' },
      { id: 'maimeng', name: '卖萌' }, { id: 'miao', name: '喵' },
    ],
  },
  {
    key: 'niang', name: '2233娘', items: [
      { id: 'daxiao', name: '大笑' }, { id: 'chijing', name: '吃惊' }, { id: 'daku', name: '大哭' }, { id: 'ye', name: '耶' },
      { id: 'maimeng', name: '卖萌' }, { id: 'yiwen', name: '疑问' }, { id: 'han', name: '汗' }, { id: 'kunhuo', name: '困惑' },
      { id: 'nu', name: '怒' }, { id: 'weiqu', name: '委屈' }, { id: 'yumen', name: '郁闷' }, { id: 'diyi', name: '第一' },
      { id: 'heshui', name: '喝水' }, { id: 'tuhun', name: '吐魂' }, { id: 'wuyan', name: '无言' },
    ],
  },
  {
    key: 'hei', name: '罗小黑', items: [
      { id: 'guzhang', name: '鼓掌' }, { id: 'nihao', name: '你好呀' }, { id: 'jiayou', name: '加油' }, { id: 'keai', name: '可可爱爱' },
      { id: 'chigua', name: '吃瓜' }, { id: 'hai', name: '嗨' }, { id: 'damai', name: '大麦' }, { id: 'ganbei', name: '干杯' },
      { id: 'caidan', name: '找彩蛋' }, { id: 'sahua', name: '撒花' }, { id: 'laile', name: '来了' }, { id: 'zaima', name: '歪在吗' },
      { id: 'qiubaoyang', name: '求包养' }, { id: 'kandianying', name: '看电影' }, { id: 'zhenbang', name: '真棒' }, { id: 'zilaishui', name: '自来水' },
    ],
  },
];
export const EMOJI_RE = /#EMOJI:([\w-]+)(?:\/([\w-]+))?#/g;
export const emojiSrc = (pack: string, id?: string) =>
  id ? `/emojis/${pack}/${id}.png` : `/emojis/${pack}.webp`;

/** 旧版左滑操作条宽度（3×74） */
export const SWIPE_ACTION_WIDTH = 222;
/** 旧版语音上限 60 秒 */
export const VOICE_MAX_SECONDS = 60;

export function getConvId(c: any): number | string {
  return c?.id ?? c?.conversation_id ?? c?.conversationId ?? c?.conv_id ?? (c?.peer?.id ? `peer-${c.peer.id}` : '');
}
export const isOnline = (c: Conv) => !!(c?.other?.online ?? c?.peer?.online ?? c?.online ?? false);
export const peerName = (c: Conv) => c?.other?.nickname || c?.other?.username || c?.peer_name || c?.peer?.nickname || c?.peer?.username || '用户';
export const peerAvatar = (c: Conv) => c?.other?.avatar ?? c?.peer_avatar ?? null;
export const peerId = (c: Conv) => Number(c?.other?.id ?? c?.peer_id ?? c?.peer?.id ?? 0);
export const convTime = (c: Conv) => c?.updated_at || c?.last_time || null;

export function normalizeMsg(m: any): Msg {
  let quote = m?.quote || null;
  if (!quote && m?.quote_snapshot) {
    try { quote = JSON.parse(m.quote_snapshot); } catch { quote = null; }
  }
  return {
    ...m,
    sender_name: m?.sender_name || m?.nickname || m?.sender?.nickname || m?.sender?.username || '用户',
    sender_avatar: m?.sender_avatar ?? m?.avatar ?? null,
    quote,
  };
}

/** 旧版 msgPreviewOf：撤回/图片/语音/文件 占位文案 */
export function msgPreviewOf(m: Msg): string {
  if (m.recalled) return '消息已撤回';
  if (m.msg_type === 'image') return '[图片]';
  if (m.msg_type === 'voice') return '[语音]';
  if (m.msg_type === 'file') return '[文件]';
  return String(m.content || '').slice(0, 120);
}

/** 旧版 convPreview：表情/图片标记清洗 + 空白折叠；新后端直接给 last_preview */
export function convPreview(c: Conv): string {
  if (c?.last_preview) return c.last_preview;
  let s = String(c?.last_message?.content || c?.last_content || '');
  s = s.replace(EMOJI_RE, '[表情]');
  s = s.replace(/#IMG:[^#]*#/g, '[图片]');
  s = s.replace(/https?:\/\/\S+\.(png|jpe?g|gif|webp)(\?\S*)?/gi, '[图片]');
  s = s.replace(/\s+/g, ' ').trim();
  if (c?.last_msg_type === 'image' || c?.last_message?.msg_type === 'image') return '[图片]';
  if (c?.last_msg_type === 'voice' || c?.last_message?.msg_type === 'voice') return '[语音]';
  return s || c?.peer_email || '暂无消息';
}

const pad = (n: number) => String(n).padStart(2, '0');

/** 旧版会话列表时间列：同日 HH:mm / 昨天 / <30天 N天前 / <365 N个月前 / 否则日期 */
export function formatRelativeTime(t?: string | null): string {
  if (!t) return '';
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const yest = new Date(now); yest.setDate(now.getDate() - 1);
  if (d.toDateString() === yest.toDateString()) return '昨天';
  const days = Math.floor((now.getTime() - d.getTime()) / 86400000);
  if (days < 30) return `${days}天前`;
  if (days < 365) return `${Math.floor(days / 30)}个月前`;
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}

/** 旧版 getTimeGroupLabel：同日 HH:mm / 昨天 HH:mm / <7天 M月D日 HH:mm / 否则本地日期 */
export function timeGroupLabel(t: string): string {
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (d.toDateString() === now.toDateString()) return hm;
  const yest = new Date(now); yest.setDate(now.getDate() - 1);
  if (d.toDateString() === yest.toDateString()) return `昨天 ${hm}`;
  const days = (now.getTime() - d.getTime()) / 86400000;
  if (days < 7) return `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`;
  return d.toLocaleDateString();
}

/** 旧版 formatNoticeTime：刚刚/分钟前/小时前/天前/M月D日(跨年加年) */
export function formatNoticeTime(t: string): string {
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return '';
  const diff = Date.now() - d.getTime();
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`;
  if (diff < 7 * 86400000) return `${Math.floor(diff / 86400000)}天前`;
  const cross = d.getFullYear() !== new Date().getFullYear();
  return `${cross ? `${d.getFullYear()}年` : ''}${d.getMonth() + 1}月${d.getDate()}日`;
}

/** 旧版 localStorage 免打扰/置顶开关（键名保持一致，老用户数据不丢） */
export function persistentMap(key: string) {
  const read = (): Record<string, boolean> => {
    try { return JSON.parse(localStorage.getItem(key) || '{}'); } catch { return {}; }
  };
  return {
    has: (id: number | string) => !!read()[String(id)],
    toggle: (id: number | string) => {
      const m = read();
      const k = String(id);
      if (m[k]) delete m[k]; else m[k] = true;
      localStorage.setItem(key, JSON.stringify(m));
      return !!m[k];
    },
  };
}
export const mutedMap = () => persistentMap('chat_muted_map');
export const pinnedMap = () => persistentMap('chat_pinned_map');

/** 通知预览/缩略图/触发者名（旧 notification-payload 同口径） */
export function noticePreview(n: Notice): string {
  if (n.category === 'login') return '';
  const c = String(n.content || '');
  try {
    const j = JSON.parse(c);
    if (j && typeof j === 'object') return String(j.preview || j.text || j.title || '');
  } catch { /* 纯文本 */ }
  return c;
}
export const noticeActorName = (n: Notice) => n.actor_name || '系统';

/** 未读分组计数（新后端无 byCategory 接口，按列表 items 归组，与面板同口径） */
export function groupUnread(items: Notice[]): Record<string, number> {
  const map: Record<string, number> = {};
  for (const n of items) {
    if (n.is_read) continue;
    map[n.category] = (map[n.category] || 0) + 1;
  }
  return map;
}

export type RenderSeg = { type: 'text'; text: string } | { type: 'emoji'; pack: string; id?: string };
/** 旧版 renderContent 的分段版（React 节点安全渲染，不做 innerHTML） */
export function splitContent(content: string): RenderSeg[] {
  const segs: RenderSeg[] = [];
  let last = 0;
  const re = new RegExp(EMOJI_RE.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) {
    if (m.index > last) segs.push({ type: 'text', text: content.slice(last, m.index) });
    segs.push({ type: 'emoji', pack: m[1], id: m[2] });
    last = m.index + m[0].length;
  }
  if (last < content.length) segs.push({ type: 'text', text: content.slice(last) });
  return segs;
}
export const isStandaloneEmoji = (content: string) => {
  const t = content.trim();
  const m = /^#EMOJI:([\w-]+)(?:\/([\w-]+))?#$/.exec(t);
  return m ? { pack: m[1], id: m[2] } : null;
};

export type Child = ReactNode;