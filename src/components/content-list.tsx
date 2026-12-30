'use client';
import { replaceFilters, useListScroll, useListNavigation, useListSearch } from '@/components/use-list-navigation';
import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Play, Search } from 'lucide-react';
import { useSite } from '@/components/site-provider';
import { useAuth } from '@/components/auth-provider';
import { PostCard } from '@/components/post-card';
import { UserAvatar } from '@/components/user-avatar';
import { api, post } from '@/lib/client';
import { toast } from 'sonner';
import type { Content } from '@/lib/types';
import { cn, formatCount, timeAgo } from '@/lib/utils';
import { previewFrame } from '@/lib/video-frame';
import { ListPagination } from '@/components/list-pagination';
import { EmptyState, ListRetry } from '@/components/empty-state';
import { PageBanners } from '@/components/site/banners';
import { MainBlocks, WidgetList, useSideBlocks } from '@/components/site/widgets';
import { StickySide } from '@/components/site/sticky-side';
import { PostListSkeleton, WorkMasonrySkeleton, VideoGridSkeleton, BannerGridSkeleton, BlocksSkeleton } from '@/components/skeletons';
import { Skeleton } from '@/components/ui/skeleton';
import { MediaImage } from '@/components/media-image';

export function ContentListPage({
  type,
  title,
  description,
  mode = 'list',
  fixedCategory,
  fixedTag,
  showTabs = true,
  bannerPage,
  blockPage = 'videos',
}: {
  type: 'post' | 'work' | 'video' | 'article' | 'all';
  title: string;
  description?: string;
  mode?: 'list' | 'grid' | 'video';
  fixedCategory?: string;
  fixedTag?: string;
  showTabs?: boolean;
  bannerPage?: string;
  blockPage?: string;
}) {
  const site = useSite();
  const { user, loading: authLoading } = useAuth();
  const target = fixedCategory ? site?.categories.find((c) => c.slug === fixedCategory) : fixedTag ? site?.tags.find((t) => t.slug === fixedTag) : null;
  const [followed, setFollowed] = React.useState(false);
  React.useEffect(() => { setFollowed(Boolean((target as any)?.followed)); }, [target]);
  const toggleFollow = async () => {
    if (!user) return toast.error('请先登录');
    if (!target) return;
    try {
      const data = await post<{ followed: boolean }>('/interactions', { action: 'follow', targetType: fixedCategory ? 'category' : 'tag', targetId: target.id });
      setFollowed(data.followed);
    } catch (e) { toast.error((e as Error).message); }
  };
  const { params, page } = useListNavigation();
  const listRef = React.useRef<HTMLDivElement>(null);
  const changePage = (next: number) => {
    replaceFilters({ page: next });
    listRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  };
  const order = params.get('sort');
  const sort = order === 'hot' || order === 'liked' ? order : 'latest';
  const category = fixedCategory || params.get('category') || '';
  const q = (params.get('q') || '').trim();
  const search = useListSearch(q);
  const categories = (site?.categories || []).filter((c) => c.kind === (type === 'article' ? 'article' : type === 'work' ? 'work' : 'post'));
  const query = useQuery({
    queryKey: ['contents', type, sort, category, fixedTag, page, q, user?.id ?? 0],
    enabled: !authLoading,
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ type, page: String(page), limit: mode === 'list' ? '10' : '12', sort });
      if (category) params.set('category', category);
      if (fixedTag) params.set('tag', fixedTag);
      if (q.trim()) params.set('q', q.trim());
      return api<{ items: Content[]; pagination: { total: number; page: number; totalPages: number; hasMore: boolean } }>(`/contents?${params.toString()}`, { signal });
    },
  });
  useListScroll(!!query.data);
  const items = query.data?.items || [];
  const pagination = query.data?.pagination;
  const sideBlocks = useSideBlocks(blockPage);
  /* 首屏纯骨架：标题 / 搜索 / 页签全部占位，刷新不混排真实文字 */
  const booted = React.useRef(false);
  if (query.data) booted.current = true;
  const widgetCtx = { search };
  const searchBox = (
    <form onSubmit={search.submit} className="relative">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
      <input {...search.input} placeholder="搜索内容" className="h-9 w-full rounded-md border border-transparent bg-muted pl-8 pr-3 text-sm max-md:text-base outline-none focus:border-primary/40 focus:bg-card" />
    </form>
  );
  if (query.isPending && !booted.current) {
    return (
      <div className="page-wrap py-4">
        {bannerPage ? <div className="mb-4"><BannerGridSkeleton /></div> : null}
        <div className="mb-4 flex items-center gap-2">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-6 w-14 rounded-md" />
        </div>
        <div className="card-surface mb-4 p-3 lg:hidden"><Skeleton className="h-9 w-full" /></div>
        <div ref={listRef} className={cn('grid scroll-mt-16 gap-4', sideBlocks.length && 'lg:grid-cols-[minmax(0,1fr)_280px]')}>
          <div className="min-w-0">
            <div className="card-surface mb-4 flex items-center gap-5 px-3 py-3">
              <Skeleton className="h-4 w-10" />
              <Skeleton className="h-4 w-10" />
              <Skeleton className="h-4 w-10" />
              <Skeleton className="ml-auto h-4 w-24" />
            </div>
            {mode === 'grid' ? <WorkMasonrySkeleton /> : mode === 'video' ? <VideoGridSkeleton /> : <PostListSkeleton count={3} />}
          </div>
          {sideBlocks.length ? (
            <StickySide className="hidden space-y-4 lg:sticky lg:block lg:self-start">
              <BlocksSkeleton blocks={sideBlocks} />
            </StickySide>
          ) : null}
        </div>
      </div>
    );
  }
  return (
    <div className="page-wrap py-4">
      {bannerPage ? <div className="mb-4"><PageBanners page={bannerPage} fallback={items} loading={query.isLoading} /></div> : null}
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-bold">{title}</h1>
          {target ? <button onClick={toggleFollow} className={cn('rounded-md border px-2.5 py-1 text-xs', followed ? 'border-border text-muted-foreground' : 'border-primary/40 text-primary')}>{followed ? '已关注' : '+ 关注'}</button> : null}
          {description ? <p className="hidden text-xs text-muted-foreground md:block">{description}</p> : null}
        </div>
      </div>
      <div className="card-surface mb-4 p-3 lg:hidden">{searchBox}</div>
      <div ref={listRef} className={cn('grid scroll-mt-16 gap-4', sideBlocks.length && 'lg:grid-cols-[minmax(0,1fr)_280px]')}>
        <div className="min-w-0">
          <div className="card-surface mb-4 flex items-center px-3">
            <div className="tab-row flex-1 border-b-0">
              <button onClick={() => { replaceFilters({ category: '', page: null }); }} className={cn('tab-item text-sm', !category && 'tab-item-active')}>全部</button>
              {showTabs && categories.map((cat) => <button key={cat.id} onClick={() => { replaceFilters({ category: cat.slug, page: null }); }} className={cn('tab-item text-sm', category === cat.slug && 'tab-item-active')}>{cat.name}</button>)}
            </div>
            <div className="ml-2 flex shrink-0 items-center gap-1 pl-2 text-xs text-muted-foreground">
              <button onClick={() => { replaceFilters({ sort: null, page: null }); }} className={cn('min-h-11 rounded-sm px-2 py-1', sort === 'latest' && 'font-medium text-primary')}>最新</button>
              <button onClick={() => { replaceFilters({ sort: 'hot', page: null }); }} className={cn('min-h-11 rounded-sm px-2 py-1', sort === 'hot' && 'font-medium text-primary')}>最热</button>
              <button onClick={() => { replaceFilters({ sort: 'liked', page: null }); }} className={cn('hidden min-h-11 rounded-sm px-2 py-1 sm:block', sort === 'liked' && 'font-medium text-primary')}>最多喜欢</button>
            </div>
          </div>
          <MainBlocks page={blockPage} ctx={widgetCtx} className="mb-4" />
          {query.isLoading ? (
            mode === 'grid' ? <WorkMasonrySkeleton /> : mode === 'video' ? <VideoGridSkeleton /> : <PostListSkeleton count={3} />
          ) : query.isError ? <ListRetry retry={() => void query.refetch()} /> : items.length ? (
            mode === 'grid' ? (
              <div className="columns-2 gap-4 sm:columns-3 xl:columns-4 [&>*]:mb-4 [&>*]:break-inside-avoid">{items.map((item) => <WorkCard key={item.id} content={item} />)}</div>
            ) : mode === 'video' ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">{items.map((item) => <VideoCard key={item.id} content={item} />)}</div>
            ) : <div className="space-y-4">{items.map((item) => <PostCard key={item.id} content={item} />)}</div>
          ) : <div className="card-surface"><EmptyState text={q.trim() ? '没有匹配的内容，试试其他关键词' : category ? '当前分类下暂无内容' : mode === 'video' ? '暂无视频' : '暂无内容'} /></div>}
          <ListPagination page={page} total={pagination?.totalPages || 0} onChange={changePage} />
        </div>
        {sideBlocks.length ? (
          <StickySide className="hidden space-y-4 lg:sticky lg:block lg:self-start">
            <WidgetList page={blockPage} region="side" ctx={widgetCtx} />
          </StickySide>
        ) : null}
      </div>
    </div>
  );
}

export function WorkCard({ content }: { content: Content }) {
  const cover = content.cover || content.images?.[0];
  return (
    <Link href={`/work/${content.id}`} className="group block overflow-hidden rounded-xl bg-card">
      <div className="overflow-hidden bg-muted">
        {cover ? <MediaImage src={cover} alt={content.title || ''} loading="lazy" sizes="(max-width: 640px) 46vw, 220px" className="w-full object-cover transition-opacity group-hover:opacity-90" fallbackClassName="aspect-[4/5]" /> : <div className="grid aspect-[4/5] w-full place-items-center text-3xl text-muted-foreground/40">{content.title?.slice(0, 1)}</div>}
      </div>
      <div className="p-2.5">
        <p className="line-clamp-2 text-sm font-medium leading-5 [overflow-wrap:anywhere]">{content.title}</p>
        <div className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
          <UserAvatar user={content.author} size={16} />
          <span className="truncate">{content.author?.nickname}</span>
          <span className="stat-num ml-auto shrink-0">{formatCount(content.like_count)} 赞</span>
        </div>
      </div>
    </Link>
  );
}

export function VideoCard({ content }: { content: Content }) {
  return (
    <Link href={`/video/${content.id}`} className="group block overflow-hidden rounded-xl bg-card">
      <div className="relative aspect-video overflow-hidden bg-black">
        {content.cover ? (
          <MediaImage src={content.cover} alt={content.title || ''} loading="lazy" sizes="(max-width: 640px) 92vw, 300px" className="size-full object-cover transition-opacity group-hover:opacity-90" />
        ) : content.video_url ? (
          <video src={content.video_url} preload="metadata" muted playsInline onLoadedMetadata={previewFrame} className="size-full object-cover" />
        ) : null}
        <span className="stat-num absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-sm bg-black/55 px-1.5 py-0.5 text-xs leading-4 text-white"><Play className="size-3 fill-current" />{formatCount(content.view_count)}</span>
      </div>
      <div className="p-2.5">
        <p className="line-clamp-2 text-sm font-medium leading-5 [overflow-wrap:anywhere] group-hover:text-primary">{content.title}</p>
        <div className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
          <UserAvatar user={content.author} size={16} />
          <span className="truncate">{content.author?.nickname}</span>
          <span className="ml-auto shrink-0">{timeAgo(content.published_at || content.created_at)}</span>
        </div>
      </div>
    </Link>
  );
}