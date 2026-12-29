'use client';

import { useId } from 'react';
import { Switch } from '@/components/ui/switch';

const PRIVACY_ROWS: [string, string, string][] = [
  ['hide_likes', '隐藏喜欢列表', '开启后其他人无法看到你喜欢的内容'],
  ['hide_following', '隐藏关注列表', '开启后其他人无法看到你关注了谁'],
  ['hide_followers', '隐藏粉丝列表', '开启后其他人无法看到你的粉丝'],
  ['hide_favorites', '隐藏收藏列表', '开启后其他人无法在你的主页看到你的收藏'],
  ['hide_status', '隐藏我的发布', '其他人无法在你的主页看到发布内容'],
  ['limit_stranger_dm', '限制陌生人私信', '仅允许关注的人给你发私信'],
];
const NOTIFY_ROWS: [string, string, string][] = [
  ['notify_message', '私信', '新私信与约稿沟通'],
  ['notify_like', '点赞', '作品和动态收到新的喜欢'],
  ['notify_comment', '评论与回复', '评论、回复和提及你的消息'],
  ['notify_system', '系统消息', '账号安全与重要站内通知'],
];

type Preference = { label: string; desc: string; checked: boolean; onChange: (checked: boolean) => void };

export function PreferenceSwitch({ label, desc, checked, onChange }: Preference) {
  const id = useId();
  return (
    <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-4 rounded-lg px-3 py-3 transition-colors hover:bg-muted/60">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{label}</span>
        <span id={id + '-desc'} className="mt-1 block text-xs leading-relaxed text-muted-foreground">{desc}</span>
      </span>
      <Switch id={id} aria-label={label} aria-describedby={id + '-desc'} checked={checked} onCheckedChange={onChange} />
    </label>
  );
}

type Props = {
  kind: 'privacy' | 'notify';
  form: Record<string, unknown>;
  onChange: (key: string, value: number) => void;
};

export function PreferenceRows({ kind, form, onChange }: Props) {
  const rows = kind === 'notify' ? NOTIFY_ROWS : PRIVACY_ROWS;
  return rows.map(([key, label, desc]) => (
    <PreferenceSwitch key={key} label={label} desc={desc}
      checked={Number(form[key] ?? (kind === 'notify' ? 1 : 0)) === 1}
      onChange={value => onChange(key, Number(value))} />
  ));
}
