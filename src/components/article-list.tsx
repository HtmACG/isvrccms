'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Eye, Heart, Image as ImageIcon, MessageCircle } from 'lucide-react';
import { MediaImage } from '@/components/media-image';
import { EmptyState } from '@/components/empty-state';
import type { Content } from '@/lib/types';
import { cn, formatCount } from '@/lib/utils';

function fullDate(raw?: string | null) {
  if (!raw) return '';
  const d = new Date(raw);
  return isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * 个人主页「文章」页签列表：与文章列表页同口径的左图右文行式布局。
 * 单一卡片背景 + 行间分隔线 + 固定尺寸封面（无封面统一占位），
 * 取代瀑布流混排，解决文章卡片高低错落、背景杂乱的问题。
 */
export function ArticleList({ items, emptyText = '暂无文章' }: { items: Content[]; emptyText?: string }) {
  const router = useRouter();
  if (!items.length) return <div className="card-surface"><EmptyState text={emptyText} /></div>;
  return (
    <div className="card-surface overflow-hidden">
      {items.map((a) => (
        <article
          key={a.id}
          onClick={() => router.push(`/article/${a.slug || a.id}`)}
          className="group flex cursor-pointer gap-4 border-b border-border px-5 py-4 last:border-0 max-md:gap-3 max-md:px-3.5 max-md:py-3"
        >
          <div className="h-[140px] w-[200px] shrink-0 overflow-hidden rounded-md bg-muted max-md:h-[84px] max-md:w-[112px] max-md:rounded-lg">
            {a.cover || a.images?.[0] ? (
              <MediaImage src={a.cover || a.images[0]} alt="" loading="lazy" sizes="(max-width: 768px) 112px, 200px" className="size-full object-cover" />
            ) : (
              <span className="grid size-full place-items-center text-muted-foreground/40"><ImageIcon className="size-8 max-md:size-6" /></span>
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col max-md:min-h-[84px]">
            <div className="flex items-center gap-2 text-[12px] leading-5">
              {a.is_pinned ? <span className="shrink-0 rounded-[3px] bg-primary px-1.5 text-[11px] font-semibold leading-4 text-white">置顶</span> : null}
              {a.category ? <span className="truncate font-medium text-amber-600 dark:text-amber-400">{a.category.name}</span> : null}
              {a.tags?.[0] ? <span className="truncate text-sky-600 dark:text-sky-400">{a.tags[0].name}</span> : null}
            </div>
            <h2 className="mt-1 truncate text-[17px] font-semibold leading-7 group-hover:text-primary max-md:line-clamp-2 max-md:h-[42px] max-md:whitespace-normal max-md:text-[15px] max-md:leading-[1.4]">
              {a.title || '未命名'}
            </h2>
            {a.summary ? <p className="mb-2.5 mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-muted-foreground max-md:hidden">{a.summary}</p> : null}
            <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-2 text-xs text-muted-foreground">
              <span>{fullDate(a.published_at || a.created_at)}</span>
              <span className={cn('ml-auto flex items-center gap-1', a.liked && 'text-primary')}>
                <Heart className={cn('size-3.5', a.liked && 'fill-current')} />{formatCount(a.like_count)}
              </span>
              <span className="flex items-center gap-1"><MessageCircle className="size-3.5" />{formatCount(a.comment_count)}</span>
              <span className="flex items-center gap-1"><Eye className="size-3.5" />{formatCount(a.view_count)}</span>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}