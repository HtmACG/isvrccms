'use client';
import * as React from 'react';
import Link from 'next/link';
import { FileText, Heart, Video } from 'lucide-react';
import { UserAvatar } from '@/components/user-avatar';
import { contentHref } from '@/components/post-card';
import { WorkModal } from '@/components/work-modal';
import { useDesktopViewport } from '@/components/image-viewer';
import { MediaImage } from '@/components/media-image';
import { useSite } from '@/components/site-provider';
import { EmptyState } from '@/components/empty-state';
import type { Content } from '@/lib/types';
import { cn, formatCount } from '@/lib/utils';

/**
 * 个人主页式瀑布流卡片：封面独立圆角块 + 标题 + 作者/点赞。
 * 桌面端点击图文就地打开小红书式弹窗，其余类型仍走详情页；移动端全部走详情页。
 */
export function WorkGrid({ items, showAuthor = true, emptyText = '暂无内容' }: { items: Content[]; showAuthor?: boolean; emptyText?: string }) {
  const desktop = useDesktopViewport();
  const site = useSite();
  // 后台开了「新窗口打开」时不走就地弹窗，直接开新页面
  const newTab = site?.features?.linkBlank === true;
  const [viewId, setViewId] = React.useState<number | null>(null);
  if (!items.length) return <div className="card-surface"><EmptyState text={emptyText} /></div>;
  return (
    <>
      <div className="columns-2 gap-2.5 min-[769px]:columns-3 min-[769px]:gap-3.5 min-[1101px]:columns-4">
        {items.map((item) => {
          const cover = item.cover || item.images?.[0];
          const href = contentHref(item);
          const openModal = item.type === 'work' && desktop && !newTab;
          const onClick = openModal ? (e: React.MouseEvent) => { e.preventDefault(); setViewId(item.id); } : undefined;
          return (
            <Link key={item.id} href={href} onClick={onClick} data-inplace={openModal ? '1' : undefined} className="group mb-4 block break-inside-avoid min-[769px]:mb-5">
              {cover ? (
                <div className="relative overflow-hidden rounded-lg bg-muted">
                  <MediaImage src={cover} alt={item.title || ''} loading="lazy" sizes="(max-width: 768px) 48vw, (max-width: 1100px) 32vw, 240px" className="block h-auto w-full transition-transform duration-200 group-hover:scale-[1.02]" fallbackClassName="aspect-[3/4]" />
                  {item.type === 'video' ? <span className="absolute right-2 top-2 rounded-md bg-black/55 p-1 text-white"><Video className="size-3.5" /></span> : null}
                </div>
              ) : (
                <div className="rounded-lg border border-border bg-card p-3">
                  <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground"><FileText className="size-3" />{item.type === 'article' ? '文章' : '帖子'}</span>
                  <p className="mt-1.5 line-clamp-2 text-[13px] font-semibold leading-5 group-hover:text-primary">{item.title || '未命名'}</p>
                  {item.summary ? <p className="mt-1.5 line-clamp-3 text-[12px] leading-5 text-muted-foreground">{item.summary}</p> : null}
                </div>
              )}
              {cover ? <p className="mt-2 line-clamp-2 px-0.5 text-[13px] font-medium leading-[1.45] group-hover:text-primary">{item.title || '未命名'}</p> : null}
              <div className="mt-1.5 flex items-center gap-1.5 px-0.5">
                {showAuthor ? (
                  <>
                    <UserAvatar user={item.author} size={18} />
                    <span className="min-w-0 truncate text-[11px] text-muted-foreground">{item.author?.nickname || '匿名'}</span>
                  </>
                ) : null}
                <span className={cn('stat-num ml-auto flex shrink-0 items-center gap-0.5 text-[11px]', item.liked ? 'text-primary' : 'text-muted-foreground/70')}>
                  <Heart className={cn('size-3.5', item.liked && 'fill-current')} />{formatCount(item.like_count)}
                </span>
              </div>
            </Link>
          );
        })}
      </div>
      {viewId != null ? <WorkModal id={viewId} onClose={() => setViewId(null)} /> : null}
    </>
  );
}