import * as React from 'react';
import {
  BookOpen, CalendarDays, Camera, Clapperboard, Code2, Coffee, Gamepad2,
  HelpCircle, Megaphone, MessagesSquare, Music, Palette, PenLine, ShoppingBag,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

/** 板块图标统一出口：自定义图片图标 > 语义映射的线性图标；任何情况下不渲染 emoji */

const isUrl = (v?: string | null) => /^(https?:|\/)/.test(v || '');

/** slug / 名称关键词 → lucide 图标（按顺序命中） */
const RULES: [RegExp, LucideIcon][] = [
  [/suibi|随笔|日记|生活|日常/i, PenLine],
  [/chahua|插画|绘画|手绘|约稿/i, Palette],
  [/sheying|摄影|照片|拍照/i, Camera],
  [/wenda|问答|求助|答疑/i, HelpCircle],
  [/gonggao|公告|站务|版务/i, Megaphone],
  [/jishu|技术|代码|开发|编程/i, Code2],
  [/youxi|游戏|电竞/i, Gamepad2],
  [/yinyue|音乐|歌/i, Music],
  [/yingshi|影视|视频|番剧/i, Clapperboard],
  [/dushu|读书|书评|小说/i, BookOpen],
  [/xianliao|闲聊|灌水|吐槽|茶馆/i, Coffee],
  [/huodong|活动|聚会|线下/i, CalendarDays],
  [/jiaoyi|交易|闲置|集市/i, ShoppingBag],
];

export function boardIconFor(name: string, slug?: string | null): LucideIcon {
  const key = `${slug || ''} ${name || ''}`;
  for (const [re, Icon] of RULES) if (re.test(key)) return Icon;
  return MessagesSquare;
}

export function BoardIcon({ icon, name, slug, className }: { icon?: string | null; name: string; slug?: string | null; className?: string }) {
  if (isUrl(icon)) return <img src={icon!} alt="" className={cn('shrink-0 rounded-full object-cover', className)} />;
  const Icon = boardIconFor(name, slug);
  return <Icon className={cn('shrink-0', className)} aria-hidden />;
}