'use client';
import { CommentCount } from '@/components/comment-count';
import { replaceFilters, useListScroll, useListNavigation } from '@/components/use-list-navigation';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Bookmark, Eye, Flag, Heart, MessageCircle, MoreHorizontal, Search, Share2, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/auth-provider';
import { useLoginDialog } from '@/components/site/login-dialog';
import { useSite } from '@/components/site-provider';
import { UserAvatar } from '@/components/user-avatar';
import { ReportDialog } from '@/components/content-detail';
import { Button } from '@/components/ui/button';
import { api, post } from '@/lib/client';
import type { Content } from '@/lib/types';
import { cn, formatDate, formatCount, timeAgo } from '@/lib/utils';
import { useShareSheet } from '@/components/site/share-sheet';
import { ListPagination } from '@/components/list-pagination';
import { EmptyState, ListRetry } from '@/components/empty-state';
import { PageBanners } from '@/components/site/banners';
import { MainBlocks, WidgetList, useMainBlocks, useSideBlocks } from '@/components/site/widgets';
import { StickySide } from '@/components/site/sticky-side';
import { ArticleRowSkeleton, ArticlesPageSkeleton } from '@/components/skeletons';
import { MediaImage } from '@/components/media-image';
import { MobileSheet } from './sheet-handle';

const FEEDS = [
  { key: '', label: '全部', sort: 'hot' },
  { key: 'new', label: '最新', sort: 'latest' },
  { key: 'like', label: '点赞量', sort: 'liked' },
];

export function ArticlesPage() {
  const site = useSite();
  const { user, loading: authLoading } = useAuth();
  const { openLogin } = useLoginDialog();
  const router = useRouter();
  const { params, page } = useListNavigation();
  const feed = FEEDS.find(f => f.key === params.get('sort'))?.key || '';
  const tag = params.get('tag') || '';
  const listRef = React.useRef<HTMLDivElement>(null);
  const changePage = (next: number) => {
    if (next === page) return;
    replaceFilters({ page: next });
    listRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  };
  const [sheetId, setSheetId] = React.useState<number | null>(null);
  const [reportId, setReportId] = React.useState<number | null>(null);
  const { share: openShare } = useShareSheet();
  const sort = FEEDS.find((f) => f.key === feed)?.sort || 'hot';
  const query = useQuery({
    queryKey: ['articles-list', sort, tag, page, user?.id ?? 0],
    enabled: !authLoading,
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ type: 'article', sort, page: String(page), limit: '10' });
      if (tag) params.set('tag', tag);
      return api<{ items: Content[]; pagination: { total: number; totalPages: number } }>(`/contents?${params.toString()}`, { signal });
    },
  });
  useListScroll(!!query.data);
  const items = query.data?.items || [];
  const pagination = query.data?.pagination;
  /* 首屏数据落地前整页纯骨架（与路由 loading 同构），不混排真实页签 / 搜索框 / 小工具标题 */
  const booted = React.useRef(false);
  if (query.data) booted.current = true;
  const liveSheetRow = sheetId == null ? null : items.find((i) => i.id === sheetId) || null;
  const lastSheetRow = React.useRef(liveSheetRow);
  if (liveSheetRow) lastSheetRow.current = liveSheetRow;
  const sheetRow = liveSheetRow || lastSheetRow.current;
  const sideBlocks = useSideBlocks('articles');
  const mainBlocks = useMainBlocks('articles');
  const widgetCtx = { tag, onTag: (slug: string) => { replaceFilters({ tag: slug, page: null }); } };
  const [sq, setSq] = React.useState('');
  const searchCard = (
    <form onSubmit={(e) => { e.preventDefault(); if (sq.trim()) router.push(`/search?q=${encodeURIComponent(sq.trim())}`); }} className="flex gap-2">
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input value={sq} onChange={(e) => setSq(e.target.value)} placeholder="搜索文章 / 内容" className="h-10 w-full rounded-md border border-border bg-muted/50 pl-9 pr-3 text-sm outline-none max-md:text-base focus:border-primary/40 focus:bg-card" />
      </div>
      <Button type="submit" size="sm" className="h-10 shrink-0 px-4 text-sm">搜索</Button>
    </form>
  );
  const tagName = (site?.tags || []).find((t) => t.slug === tag)?.name;
  const act = async (action: 'like' | 'favorite', row: Content) => {
    if (!user) return openLogin('/articles');
    try { await post('/interactions', { action, targetType: 'content', targetId: row.id, active: !(action === 'like' ? row.liked : row.favorited) }); query.refetch(); } catch (e) { toast.error((e as Error).message); }
  };
  const share = (a: Content) => {
    openShare({ url: `${window.location.origin}/article/${a.slug || a.id}`, title: a.title });
    setSheetId(null);
  };
  if (query.isPending && !booted.current) return <ArticlesPageSkeleton sideBlocks={sideBlocks} mainBlocks={mainBlocks} />;
  return (
    <div className="page-wrap article-channel py-4">
      <div className="card-surface mb-4 p-3 min-[961px]:hidden">{searchCard}</div>
      <div className={cn('grid gap-4', sideBlocks.length && 'min-[961px]:grid-cols-[minmax(0,1fr)_324px]')}>
        <div className="min-w-0">
          {/* 轮播置于左列：侧栏小工具与轮播顶对齐（同论坛页排布） */}
          <div className="mb-4"><PageBanners page="articles" fallback={items} loading={query.isLoading} /></div>
          <MainBlocks page="articles" ctx={widgetCtx} className="mb-4" />
          {/* 列表 */}
          <div ref={listRef} className="card-surface scroll-mt-16 overflow-hidden">
            <div className="flex items-center gap-1.5 px-5 py-3.5 max-md:overflow-x-auto max-md:px-3.5 max-md:py-2.5">
              <div className="seg-tabs">
                {FEEDS.map((f) => (
                  <button key={f.key} onClick={() => { replaceFilters({ sort: f.key, page: null }); }} data-active={feed === f.key}>{f.label}</button>
                ))}
              </div>
              {tag ? (
                <span className="ml-2 inline-flex shrink-0 items-center gap-1 rounded-sm bg-accent px-2.5 py-1 text-xs text-primary">
                  <span className="max-w-36 truncate"># {tagName || tag}</span>
                  <button aria-label="清除标签筛选" onClick={() => { replaceFilters({ tag: null, page: null }); }}><X className="size-3" /></button>
                </span>
              ) : null}
            </div>
            {query.isLoading ? (
              <div className="space-y-0">{Array.from({ length: 10 }, (_, i) => <ArticleRowSkeleton key={i} />)}</div>
            ) : query.isError ? (
              <ListRetry retry={() => void query.refetch()} />
            ) : items.length ? items.map((a) => (
              <article key={a.id} className="article-row group relative">
                {(a.cover || a.images?.[0]) && (
                  <div className="article-cover">
                    <MediaImage src={a.cover || a.images[0]} alt={a.title || '文章封面'} loading="lazy" sizes="(max-width: 768px) 92px, 176px" className="size-full object-cover" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs leading-5">
                    {a.is_pinned ? <span className="shrink-0 rounded-[3px] bg-primary px-1.5 text-xs font-semibold leading-4 text-white">置顶</span> : null}
                    {a.is_official ? <span className="shrink-0 rounded-[3px] bg-admin px-1.5 text-xs font-semibold leading-4 text-white">官方</span> : null}
                    {a.category ? <span className="truncate font-medium text-amber-800 dark:text-amber-400">{a.category.name}</span> : null}
                    {a.tags?.[0] ? <span className="truncate text-sky-800 dark:text-sky-400">{a.tags[0].name}</span> : null}
                  </div>
                  <h2 className="mt-1 text-[17px] font-semibold leading-6 group-hover:text-primary-ink max-md:text-base">
                    <Link href={`/article/${a.slug || a.id}`} className="after:absolute after:inset-0">
                      <span className="line-clamp-2">{a.title || '无标题'}</span>
                    </Link>
                  </h2>
                  {a.summary && a.summary !== a.title && <p className="mt-1.5 line-clamp-2 text-sm leading-5 text-secondary-foreground max-md:hidden">{a.summary}</p>}
                </div>
                <div className="article-byline">
                  <Link href={`/furid/${a.author?.fur_id || ''}`} className="relative flex min-w-0 items-center gap-1.5 hover:text-primary-ink max-md:min-h-11">
                    <UserAvatar user={a.author} size={20} />
                    <span className="truncate">{a.author?.nickname || '匿名'}</span>
                  </Link>
                  <span className="shrink-0 max-md:hidden">{formatDate(a.published_at || a.created_at)}</span>
                  <span className="shrink-0 md:hidden">{timeAgo(a.published_at || a.created_at)}</span>
                  <span className={cn('ml-auto flex items-center gap-1 max-md:hidden', a.liked && 'text-primary')}><Heart className={cn('size-3.5', a.liked && 'fill-current')} />{formatCount(a.like_count)}</span>
                  {site?.features.comment !== false && <span className="flex items-center gap-1 max-md:hidden"><MessageCircle className="size-3.5" /><CommentCount item={a} /></span>}
                  <span className="flex shrink-0 items-center gap-1 max-md:ml-auto"><Eye className="size-3.5" />{formatCount(a.view_count)}</span>
                  <button aria-label="更多操作" onClick={() => setSheetId(a.id)} className="relative -mr-2.5 grid size-11 shrink-0 place-items-center rounded-lg active:bg-muted md:hidden"><MoreHorizontal className="size-[18px]" /></button>
                </div>
              </article>
            )) : <EmptyState text={tag ? '当前标签下暂无文章' : '暂无文章'} />}
            <ListPagination page={page} total={pagination?.totalPages || 0} onChange={changePage} />
          </div>
        </div>
        {/* 侧栏小工具：由后台「内容模块化」配置 */}
        {sideBlocks.length ? (
          <StickySide className="hidden flex-col gap-4 self-start min-[961px]:sticky min-[961px]:flex">
            <WidgetList page="articles" region="side" ctx={widgetCtx} />
          </StickySide>
        ) : null}
      </div>
      {/* 手机文章操作底部面板 */}
      {sheetRow ? (
        <MobileSheet title="文章操作" open={!!liveSheetRow} close={() => setSheetId(null)}>
          <div className="overflow-hidden rounded-lg bg-muted/60">
            {(site?.features.like !== false || sheetRow.liked) && <button onClick={() => act('like', sheetRow)} className="flex w-full items-center gap-3 border-b border-border/60 px-4 py-3.5 text-sm">
              <Heart className={cn('size-4', sheetRow.liked ? 'fill-current text-primary' : 'text-muted-foreground')} />点赞
            </button>}
            {(site?.features.favorite !== false || sheetRow.favorited) && <button onClick={() => act('favorite', sheetRow)} className="flex w-full items-center gap-3 border-b border-border/60 px-4 py-3.5 text-sm">
              <Bookmark className={cn('size-4', sheetRow.favorited ? 'fill-current text-primary' : 'text-muted-foreground')} />收藏
            </button>}
            {(site?.features.share !== false) && <button onClick={() => share(sheetRow)} className="flex w-full items-center gap-3 px-4 py-3.5 text-sm">
              <Share2 className="size-4 text-muted-foreground" />转发
            </button>}
          </div>
          <div className="mt-2 overflow-hidden rounded-lg bg-muted/60">
            <button onClick={() => { setReportId(sheetRow.id); setSheetId(null); }} className="flex w-full items-center gap-3 px-4 py-3.5 text-sm text-primary">
              <Flag className="size-4" />举报
            </button>
          </div>
        </MobileSheet>
      ) : null}
      <ReportDialog open={reportId != null} onOpenChange={(v) => { if (!v) setReportId(null); }} targetId={reportId || 0} />
    </div>
  );
}