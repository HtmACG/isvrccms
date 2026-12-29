'use client';
import * as React from 'react';
import { ArrowUp, BookOpenText, ChatCircleDots, Flag, Heart, PaperPlaneRight, Star } from '@phosphor-icons/react';
import { useSite } from '@/components/site-provider';
import type { Content } from '@/lib/types';
import { cn, formatCount } from '@/lib/utils';

type FloatingItem = {
  key: string;
  label: string;
  icon: React.ReactNode;
  count?: number;
  active?: boolean;
  show?: boolean;
  onClick: () => void;
};

/** 正文左侧快捷悬浮操作条：阅读模式 / 分享 / 评论 / 收藏 / 举报 / 喜欢（+回顶），宽屏正文左侧留白区显示 */
export function FloatingActions({ content, onLike, onFavorite, onShare, onReport, reading, onToggleReading }: {
  content: Content;
  onLike: () => void;
  onFavorite: () => void;
  onShare: () => void;
  onReport: () => void;
  /** 阅读模式（仅文章详情启用）：进入后只保留本按钮用于退出，其余按钮隐藏 */
  reading?: boolean;
  onToggleReading?: () => void;
}) {
  const site = useSite();
  const f = site?.features;
  const [showTop, setShowTop] = React.useState(false);
  React.useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 400);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  // 七个圆形按钮统一使用填充式（fill）图标，采用 Phosphor 实心图标确保轮廓干净、细节有镂空
  const items: FloatingItem[] = [
    ...(onToggleReading ? [{
      key: 'reading',
      label: reading ? '退出阅读模式' : '阅读模式',
      icon: <BookOpenText size={19} weight="fill" />,
      active: Boolean(reading),
      onClick: onToggleReading,
    }] : []),
    { key: 'share', label: '分享', icon: <PaperPlaneRight size={19} weight="fill" />, show: f?.share !== false, onClick: onShare },
    { key: 'comment', label: '评论', icon: <ChatCircleDots size={19} weight="fill" />, count: content.comment_count, show: f?.comment !== false, onClick: () => document.getElementById('comments')?.scrollIntoView({ behavior: 'smooth' }) },
    { key: 'favorite', label: '收藏', icon: <Star size={19} weight="fill" />, count: content.favorite_count, active: content.favorited, show: !!content.favorited || f?.favorite !== false, onClick: onFavorite },
    { key: 'report', label: '举报', icon: <Flag size={19} weight="fill" />, onClick: onReport },
    { key: 'like', label: '喜欢', icon: <Heart size={19} weight="fill" />, count: content.like_count, active: content.liked, show: !!content.liked || f?.like !== false, onClick: onLike },
  ];
  // 阅读模式：除「阅读模式」开关外的按钮与回顶全部隐藏，避免遮挡文章视线
  const visible = items.filter((it) => it.show !== false && (!reading || it.key === 'reading'));
  const tooltipPos = reading
    ? 'left-full ml-2 rounded-r-full'
    : 'right-full mr-2 rounded-l-full';
  return (
    // 普通模式水平贴着文章卡片左缘：1200 容器 + 20px 内边距 - 44px 按钮宽 - 8px 间隙；标签朝左避免遮正文
    // 阅读模式固定在视口左上角，只保留退出按钮，任何屏宽都能点到
    <div
      className={cn(
        'fixed z-40 flex-col items-center gap-3',
        reading ? 'reading-actions left-4 top-4 z-50 flex' : 'left-[calc(50%-632px)] top-[73px] hidden min-[1440px]:flex',
      )}
      aria-label="快捷操作"
      data-reading-mode={reading ? 'true' : undefined}
    >
      {visible.map((it) => (
        <div key={it.key} className="flex flex-col items-center gap-1">
          <button
            type="button"
            aria-label={it.label}
            aria-pressed={it.key === 'reading' ? Boolean(reading) : undefined}
            title={it.key === 'reading' ? it.label : undefined}
            onClick={it.onClick}
            className={cn(
              'group relative grid size-11 place-items-center rounded-full border border-border bg-card text-muted-foreground shadow-sm transition-colors hover:border-primary/40 hover:text-primary',
              it.active && 'border-primary/40 text-primary',
            )}
          >
            {it.icon}
            <span className={cn('pointer-events-none absolute top-1/2 -translate-y-1/2 whitespace-nowrap bg-[#2b2f3a] px-3.5 py-2 text-xs text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100', tooltipPos)}>{it.label}</span>
          </button>
          {it.count != null ? <span className={cn('stat-num text-[11px] leading-none text-muted-foreground', it.active && 'text-primary')}>{formatCount(it.count)}</span> : null}
        </div>
      ))}
      {showTop && !reading ? (
        <button
          type="button"
          aria-label="回顶"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="group relative grid size-11 place-items-center rounded-full border border-border bg-card text-muted-foreground shadow-sm transition-colors hover:border-primary/40 hover:text-primary"
        >
          <ArrowUp size={19} weight="fill" />
          <span className={cn('pointer-events-none absolute top-1/2 -translate-y-1/2 whitespace-nowrap bg-[#2b2f3a] px-3.5 py-2 text-xs text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100', tooltipPos)}>回顶</span>
        </button>
      ) : null}
    </div>
  );
}