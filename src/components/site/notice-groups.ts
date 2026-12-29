import { formatDateTime } from '@/lib/utils';
import type { ElementType } from 'react';
import { AtSign, Bell, Heart, Megaphone, MessageCircle, Settings } from 'lucide-react';

/**
 * 通知分组元数据（旧版 notification-categories.ts 同口径，全站唯一维护点）：
 * 分组 key 只用于前端展示，真正查库用 cats（后端 category 单值）。
 * 新版新增分类（favorite/follow/login）归入对应分组，保证历史数据不丢。
 */
export interface NoticeGroupMeta {
  key: string;
  label: string;
  short: string;
  icon: ElementType;
  cats: string[];
  /** 旧版 notification-categories.ts 的图标底色（迁移页侧栏/宫格用） */
  color: string;
}

export const NOTICE_GROUPS: NoticeGroupMeta[] = [
  { key: 'all', label: '全部通知', short: '全部', icon: Bell, cats: [], color: '#ecf5ff' },
  { key: 'mention', label: '@我的', short: '@我', icon: AtSign, cats: ['mention'], color: '#fdf6ec' },
  { key: 'interaction', label: '互动消息', short: '互动', icon: Heart, cats: ['like', 'favorite', 'comment', 'reply', 'follow'], color: '#fef0f0' },
  { key: 'message', label: '私信提醒', short: '私信', icon: MessageCircle, cats: ['message'], color: '#eef7ff' },
  { key: 'system', label: '系统通知', short: '系统', icon: Settings, cats: ['system', 'system-ban', 'system-unban', 'login'], color: '#f0f9eb' },
  { key: 'announcement', label: '公告', short: '公告', icon: Megaphone, cats: ['announcement'], color: '#f4f4f5' },
];

export const ACTION_TEXT: Record<string, string> = {
  like: '喜欢了你的内容', favorite: '收藏了你的内容', comment: '评论了你', reply: '回复了你',
  mention: '提到了你', follow: '关注了你', message: '给你发了私信',
};

/** 互动类通知（展示触发者头像 + 动作文案 + 摘要/缩略图 + 删除菜单） */
export const INTERACTION_CATS = new Set(['like', 'favorite', 'comment', 'reply', 'mention', 'follow', 'message']);

/** 登录操作通知结构化 payload（content 为 JSON） */
export interface LoginPayload {
  device?: string;
  method?: string;
  region?: string;
  country?: string | null;
  province?: string | null;
  city?: string | null;
  isp?: string | null;
  ip?: string | null;
  time?: string;
  text?: string;
}

export function loginPayload(n: any): LoginPayload | null {
  if (n?.category !== 'login') return null;
  try {
    const parsed = JSON.parse(n.content);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch { return null; }
}

const loginText = (value: unknown): string => {
  const s = String(value ?? '').trim();
  return /^(null|undefined|none|unknown)$/i.test(s) ? '' : s;
};

/**
 * 登录提醒的地点结构化行：新记录展示 国家/省份/地区/运营商/登录 IP；
 * 历史记录只有 region 时回退为「参考登录地 + 登录 IP」，避免把旧省份值误标成城市。
 */
export function loginGeoRows(lp: LoginPayload | null | undefined): { label: string; value: string }[] {
  const country = loginText(lp?.country);
  const province = loginText(lp?.province);
  const city = loginText(lp?.city);
  const isp = loginText(lp?.isp);
  const ip = loginText(lp?.ip);
  const region = loginText(lp?.region);
  if (country || province || city) {
    return [
      { label: '国家', value: country || '未知' },
      { label: '省份', value: province || '未知' },
      { label: '地区', value: city || '未知' },
      { label: '运营商', value: isp || '未知' },
      { label: '登录 IP', value: ip || '未知' },
    ];
  }
  return [
    { label: '参考登录地', value: region || '未知地区' },
    { label: '运营商', value: isp || '未知' },
    { label: '登录 IP', value: ip || '未知' },
  ];
}

/** 紧凑摘要：国家 省份 地区 · 运营商 · IP（旧记录回退 region） */
export function loginLocationSummary(lp: LoginPayload | null | undefined): string {
  const place = [loginText(lp?.country), loginText(lp?.province), loginText(lp?.city)]
    .filter((x) => x && x !== '未知').join(' ');
  const parts = [place || loginText(lp?.region), loginText(lp?.isp), loginText(lp?.ip)]
    .filter((x) => x && x !== '未知');
  return parts.join(' · ') || '未知地区';
}

export function loginDetailRows(detail: LoginPayload, createdAt: string) {
  return [
    { label: '设备/平台', value: detail.device },
    { label: '登录方式', value: detail.method },
    ...loginGeoRows(detail),
    { label: '登录时间', value: detail.time || formatDateTime(createdAt) },
  ].filter(row => row.value && row.value !== '未知' && row.value !== '未知地区');
}
