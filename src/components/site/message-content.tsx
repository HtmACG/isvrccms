'use client';
import * as React from 'react';
import Link from 'next/link';

export interface MessageMention { id: number; nickname: string; username?: string }

const EMOJI_MAX = 141;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 会话列表等纯文本预览：表情令牌转 [表情] */
export function messagePreview(content: string): string {
  return String(content || '').replace(/\[emoji:\d{1,3}\]/g, '[表情]');
}

export function parseMentions(raw: unknown): MessageMention[] {
  if (Array.isArray(raw)) return raw.filter((m) => m && m.id && m.nickname);
  if (typeof raw === 'string' && raw) {
    try { const v = JSON.parse(raw); return Array.isArray(v) ? v.filter((m: any) => m && m.id && m.nickname) : []; } catch { return []; }
  }
  return [];
}

/** 私信内容渲染：[emoji:N] → 表情图片；@昵称 → 用户空间链接（基于落库的 mentions） */
export function MessageContent({ content, mentions, dark }: { content: string; mentions?: MessageMention[]; dark?: boolean }) {
  const nodes: React.ReactNode[] = [];
  let key = 0;
  const mentionList = (mentions || []).slice().sort((a, b) => b.nickname.length - a.nickname.length);
  const mentionRe = mentionList.length ? new RegExp(`@(${mentionList.map((m) => escapeRe(m.nickname)).join('|')})`, 'g') : null;
  const byNickname = new Map(mentionList.map((m) => [m.nickname, m.id]));

  const pushText = (text: string) => {
    if (!mentionRe) { nodes.push(text); return; }
    let last = 0; let m: RegExpExecArray | null;
    mentionRe.lastIndex = 0;
    while ((m = mentionRe.exec(text))) {
      if (m.index > last) nodes.push(text.slice(last, m.index));
      const id = byNickname.get(m[1]);
      nodes.push(
        <Link key={key++} href={`/user/${id}`} className={dark ? 'font-medium underline underline-offset-2' : 'font-medium text-primary hover:underline'} onClick={(e) => e.stopPropagation()}>
          @{m[1]}
        </Link>,
      );
      last = m.index + m[0].length;
    }
    if (last < text.length) nodes.push(text.slice(last));
  };

  const re = /\[emoji:(\d{1,3})\]/g;
  let last = 0; let m: RegExpExecArray | null;
  const text = String(content || '');
  while ((m = re.exec(text))) {
    if (m.index > last) pushText(text.slice(last, m.index));
    const n = Number(m[1]);
    if (n >= 1 && n <= EMOJI_MAX) {
      nodes.push(<img key={key++} src={`/emoji/emoji_${n}.png`} alt="[表情]" className="inline-block size-6 align-[-4px]" draggable={false} />);
    } else {
      nodes.push(m[0]);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) pushText(text.slice(last));
  return <>{nodes}</>;
}