'use client';
import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Heart, Video } from 'lucide-react';
import { useSite } from '@/components/site-provider';
import { UserAvatar } from '@/components/user-avatar';
import { api } from '@/lib/client';
import type { Content } from '@/lib/types';
import { cn, formatCount } from '@/lib/utils';
import { EmptyState, ListEnd } from '@/components/empty-state';
import { MainBlocks, WidgetList, useSideBlocks } from '@/components/site/widgets';
import { StickySide } from '@/components/site/sticky-side';
import { BlocksSkeleton, WorkMasonrySkeleton } from '@/components/skeletons';
import { Skeleton } from '@/components/ui/skeleton';
import { MediaImage } from '@/components/media-image';
import { WorkModal } from '@/components/work-modal';
import { useDesktopViewport } from '@/components/image-viewer';

/* 旧版图文探索页：胶囊页签 + 通栏瀑布流（图片独立圆角块，标题/作者/点赞在图下），无侧栏 */

function pubDate(raw?: string | null) {
  if (!raw) return '';
  const d = new Date(raw);
  if (isNaN(d.getTime())) return '';
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return '刚刚';
  if (diff < 3600) return `${Math.floor(diff / 60)}分钟前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}小时前`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}天前`;
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function ExplorePage() {
  const site = useSite();
  const [cat, setCat] = React.useState('');
  const [viewId, setViewId] = React.useState<number | null>(null);
  const desktop = useDesktopViewport();
  const cats = (site?.categories || []).filter((c) => c.kind === 'work');
  const query = useQuery({
    queryKey: ['explore-works', cat],
    queryFn: () => {
      const params = new URLSearchParams({ type: 'work', sort: 'hot', page: '1', limit: '30' });
      if (cat) params.set('category', cat);
      return api<{ items: Content[] }>(`/contents?${params.toString()}`);
    },
  });
  const items = query.data?.items || [];
  const tabs = [{ slug: '', name: '热门' }, ...cats.map((c) => ({ slug: c.slug, name: c.name }))];
  const sideBlocks = useSideBlocks('explore');
  /* 首屏纯骨架：页签也占位，避免刷新时真实文字混进骨架期 */
  const booted = React.useRef(false);
  if (query.data) booted.current = true;
  if (query.isLoading && !booted.current) {
    return (
      <div className="page-wrap gallery py-4 md:py-5">
        <div className={cn('grid gap-4', sideBlocks.length && 'min-[1101px]:grid-cols-[minmax(0,1fr)_300px]')}>
          <div className="min-w-0">
            <div className="tab-row card-surface mb-4 px-3">
              {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="my-2.5 h-4 w-10 shrink-0" />)}
            </div>
            <WorkMasonrySkeleton count={30} narrow={sideBlocks.length > 0} />
          </div>
          {sideBlocks.length ? (
            <StickySide className="hidden space-y-3 self-start min-[1101px]:sticky min-[1101px]:block">
              <BlocksSkeleton blocks={sideBlocks} />
            </StickySide>
          ) : null}
        </div>
      </div>
    );
  }
  return (
    <div className="page-wrap gallery py-4 md:py-5">
      <div className={cn('grid gap-4', sideBlocks.length && 'min-[1101px]:grid-cols-[minmax(0,1fr)_300px]')}>
        <div className="min-w-0">
          {/* 分类栏与首页同款下划线选项卡 */}
          <div className="tab-row card-surface mb-4 px-3" role="tablist">
            {tabs.map((t) => (
              <button key={t.slug} role="tab" aria-selected={cat === t.slug} onClick={() => setCat(t.slug)} className={cn('tab-item', cat === t.slug && 'tab-item-active')}>{t.name}</button>
            ))}
          </div>
          <MainBlocks page="explore" className="mb-4" />
          {query.isLoading ? (
            <WorkMasonrySkeleton count={30} narrow={sideBlocks.length > 0} />
          ) : query.isError ? (
            <button className="card-surface min-h-11 w-full" onClick={() => void query.refetch()}>加载失败，点击重试</button>
          ) : items.length ? (
            <div className={cn('columns-2 gap-2.5 min-[769px]:columns-3 min-[769px]:gap-3.5', sideBlocks.length ? 'min-[1101px]:columns-3' : 'min-[1101px]:columns-4')}>
              {items.map((w) => {
                const cover = w.cover || w.images?.[0];
                const href = w.type === 'video' ? `/video/${w.id}` : `/work/${w.id}`;
                const onClick = w.type !== 'video' && desktop && site?.features?.linkBlank !== true ? (e: React.MouseEvent) => { e.preventDefault(); setViewId(w.id); } : undefined;
                return (
                  <Link key={w.id} href={href} onClick={onClick} data-inplace={onClick ? '1' : undefined} className="gallery-item group mb-4 block break-inside-avoid min-[769px]:mb-6">
                    <div className="relative overflow-hidden rounded-lg bg-muted">
                      {cover ? <MediaImage src={cover} alt={w.title || ''} loading="lazy" sizes="(max-width: 768px) 48vw, (max-width: 1100px) 32vw, 240px" className="block h-auto w-full" fallbackClassName="aspect-[3/4]" /> : <div className="h-[200px] w-full" />}
                      {w.type === 'video' ? <span className="absolute right-2 top-2 rounded-md bg-black/55 p-1 text-white"><Video className="size-3.5" /></span> : null}
                    </div>
                    <p className="mt-2.5 line-clamp-2 px-0.5 text-sm font-semibold leading-[1.45] group-hover:text-primary">{w.title || '未命名图文'}</p>
                    <div className="mt-2 flex items-center gap-1.5 px-0.5">
                      <UserAvatar user={w.author} size={20} />
                      <span className="min-w-0 truncate text-xs text-muted-foreground">{w.author?.nickname || '匿名'}</span>
                      <span className="min-w-0 truncate text-[11px] text-muted-foreground/70">· {pubDate(w.published_at || w.created_at)}</span>
                      <span className={cn('ml-auto flex shrink-0 items-center gap-0.5 text-xs', w.liked ? 'text-primary' : 'text-muted-foreground/70')}>
                        <Heart className={cn('size-3.5', w.liked && 'fill-current')} />{formatCount(w.like_count)}
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <EmptyState text="该分类下暂无图文" />
          )}
          {!query.isLoading && items.length ? <ListEnd /> : null}
        </div>
        {sideBlocks.length ? (
          <StickySide className="hidden space-y-3 self-start min-[1101px]:sticky min-[1101px]:block">
            <WidgetList page="explore" region="side" />
          </StickySide>
        ) : null}
      </div>
      {viewId != null ? <WorkModal id={viewId} onClose={() => setViewId(null)} /> : null}
    </div>
  );
}