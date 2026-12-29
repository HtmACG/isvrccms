'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Bookmark, ChevronLeft, ChevronRight, Eye, Flag, Heart, Image as ImageIcon, MessageCircle, MoreHorizontal, Search, Share2, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/auth-provider';
import { useLoginDialog } from '@/components/site/login-dialog';
import { useSite } from '@/components/site-provider';
import { UserAvatar } from '@/components/user-avatar';
import { ReportDialog } from '@/components/content-detail';
import { Button } from '@/components/ui/button';
import { api, post } from '@/lib/client';
import type { Content } from '@/lib/types';
import { cn, formatCount, timeAgo } from '@/lib/utils';
import { useShareSheet } from '@/components/site/share-sheet';
import { EmptyState, ListEnd } from '@/components/empty-state';
import { PageBanners } from '@/components/site/banners';
import { MainBlocks, WidgetList, useMainBlocks, useSideBlocks } from '@/components/site/widgets';
import { StickySide } from '@/components/site/sticky-side';
import { ArticleRowSkeleton, ArticlesPageSkeleton } from '@/components/skeletons';
import { MediaImage } from '@/components/media-image';
import { usePresence } from '@/components/use-presence';

/* 旧版文章列表页：分类卡 + 活跃用户条 + 左图右文列表 + 方形分页；侧栏推荐文章/热门文章/标签 */
const FEEDS = [
  { key: '', label: '全部', sort: 'hot' },
  { key: 'new', label: '最新', sort: 'latest' },
  { key: 'like', label: '点赞量', sort: 'liked' },
];

function fullDate(raw?: string | null) {
  if (!raw) return '';
  const d = new Date(raw);
  return isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function pageWindow(page: number, total: number): (number | 'gap')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const nums = [...new Set([1, total, page - 1, page, page + 1].filter((n) => n >= 1 && n <= total))].sort((a, b) => a - b);
  const out: (number | 'gap')[] = [];
  nums.forEach((n, i) => {
    if (i > 0 && n - (nums[i - 1] as number) > 1) out.push('gap');
    out.push(n);
  });
  return out;
}

export function ArticlesPage() {
  const site = useSite();
  const { user } = useAuth();
  const { openLogin } = useLoginDialog();
  const router = useRouter();
  const [feed, setFeed] = React.useState('');
  const [tag, setTag] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [sheetId, setSheetId] = React.useState<number | null>(null);
  const [reportId, setReportId] = React.useState<number | null>(null);
  const { share: openShare } = useShareSheet();
  const sort = FEEDS.find((f) => f.key === feed)?.sort || 'hot';
  const query = useQuery({
    queryKey: ['articles-list', sort, tag, page],
    queryFn: () => {
      const params = new URLSearchParams({ type: 'article', sort, page: String(page), limit: '10' });
      if (tag) params.set('tag', tag);
      return api<{ items: Content[]; pagination: { total: number; totalPages: number } }>(`/contents?${params.toString()}`);
    },
  });
  const items = query.data?.items || [];
  const pagination = query.data?.pagination;
  /* 首屏数据落地前整页纯骨架（与路由 loading 同构），不混排真实页签 / 搜索框 / 小工具标题 */
  const booted = React.useRef(false);
  if (query.data) booted.current = true;
  const liveSheetRow = sheetId == null ? null : items.find((i) => i.id === sheetId) || null;
  const lastSheetRow = React.useRef(liveSheetRow);
  if (liveSheetRow) lastSheetRow.current = liveSheetRow;
  const sheetPresence = usePresence(liveSheetRow != null, 240);
  const sheetRow = sheetPresence.mounted ? (liveSheetRow || lastSheetRow.current) : null;
  const sideBlocks = useSideBlocks('articles');
  const mainBlocks = useMainBlocks('articles');
  const widgetCtx = { tag, onTag: (slug: string) => { setTag(slug); setPage(1); } };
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
  if (query.isLoading && !booted.current) return <ArticlesPageSkeleton sideBlocks={sideBlocks} mainBlocks={mainBlocks} />;
  return (
    <div className="page-wrap py-4">
      <div className="card-surface mb-4 p-3 min-[961px]:hidden">{searchCard}</div>
      <div className={cn('grid gap-4', sideBlocks.length && 'min-[961px]:grid-cols-[minmax(0,1fr)_300px]')}>
        <div className="min-w-0">
          {/* 轮播置于左列：侧栏小工具与轮播顶对齐（同论坛页排布） */}
          <div className="mb-4"><PageBanners page="articles" fallback={items} loading={query.isLoading} /></div>
          <MainBlocks page="articles" ctx={widgetCtx} className="mb-4" />
          {/* 列表 */}
          <div className="card-surface overflow-hidden">
            <div className="flex items-center gap-1.5 border-b border-border px-5 py-3.5 max-md:overflow-x-auto max-md:px-3.5 max-md:py-2.5">
              <div className="seg-tabs">
                {FEEDS.map((f) => (
                  <button key={f.key} onClick={() => { setFeed(f.key); setPage(1); }} data-active={feed === f.key}>{f.label}</button>
                ))}
              </div>
              {tag ? (
                <span className="ml-2 inline-flex shrink-0 items-center gap-1 rounded-sm border border-primary/30 bg-accent px-2.5 py-1 text-xs text-primary">
                  # {tagName || tag}
                  <button aria-label="清除标签筛选" onClick={() => { setTag(''); setPage(1); }}><X className="size-3" /></button>
                </span>
              ) : null}
            </div>
            {query.isLoading ? (
              <div className="space-y-0">{Array.from({ length: 10 }, (_, i) => <ArticleRowSkeleton key={i} />)}</div>
            ) : items.length ? items.map((a) => (
              <article key={a.id} onClick={() => router.push(`/article/${a.slug || a.id}`)} className="group relative flex cursor-pointer gap-4 border-b border-border px-5 py-4 last:border-0 max-md:gap-3 max-md:border-b max-md:px-3.5 max-md:py-3.5 max-md:pr-10 max-md:active:bg-muted/40">
                <div className="h-[140px] w-[200px] shrink-0 overflow-hidden rounded-md bg-muted max-md:h-[84px] max-md:w-[112px] max-md:rounded-lg max-[359px]:h-[76px] max-[359px]:w-[100px]">
                  {a.cover || a.images?.[0] ? <MediaImage src={a.cover || a.images[0]} alt="" loading="lazy" sizes="(max-width: 768px) 112px, 200px" className="size-full object-cover" /> : <span className="grid size-full place-items-center text-muted-foreground/40"><ImageIcon className="size-8 max-md:size-6" /></span>}
                </div>
                <div className="flex min-w-0 flex-1 flex-col max-md:min-h-[84px] max-[359px]:min-h-[76px]">
                  <div className="flex items-center gap-2 text-[12px] leading-5">
                    {a.is_pinned ? <span className="shrink-0 rounded-[3px] bg-primary px-1.5 text-[11px] font-semibold leading-4 text-white">置顶</span> : null}
                    {a.is_official ? <span className="shrink-0 rounded-[3px] bg-admin px-1.5 text-[11px] font-semibold leading-4 text-white">官方</span> : null}
                    {a.category ? <span className="truncate font-medium text-amber-600 dark:text-amber-400">{a.category.name}</span> : null}
                    {a.tags?.[0] ? <span className="truncate text-sky-600 dark:text-sky-400">{a.tags[0].name}</span> : null}
                  </div>
                  <h2 className="mt-1 truncate text-[17px] font-semibold leading-7 group-hover:text-primary max-md:line-clamp-2 max-md:block max-md:h-[45px] max-md:text-base max-md:leading-[1.4]">
                    <span className="truncate max-md:whitespace-normal">{a.title}</span>
                  </h2>
                  {a.summary ? <p className="mb-2.5 mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-muted-foreground max-md:hidden">{a.summary}</p> : null}
                  <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-2 text-xs text-muted-foreground max-md:text-secondary-foreground/80">
                    <button onClick={(e) => { e.stopPropagation(); router.push(`/furid/${a.author?.fur_id || ''}`); }} className="flex items-center gap-1.5 hover:text-primary max-md:min-h-7 max-md:basis-full max-md:py-0.5">
                      <span className="md:hidden"><UserAvatar user={a.author} size={18} /></span>
                      <span className="hidden md:inline-flex"><UserAvatar user={a.author} size={22} /></span>
                      <span className="truncate max-md:text-sm">{a.author?.nickname || '匿名'}</span>
                    </button>
                    <span className="ml-auto hidden items-center gap-3 md:flex">
                      <span>{fullDate(a.published_at || a.created_at)}</span>
                      <span className={cn('flex items-center gap-1', a.liked && 'text-primary')}><Heart className={cn('size-3.5', a.liked && 'fill-current')} />{formatCount(a.like_count)}</span>
                      <span className="flex items-center gap-1"><MessageCircle className="size-3.5" />{formatCount(a.comment_count)}</span>
                      <span className="flex items-center gap-1"><Eye className="size-3.5" />{formatCount(a.view_count)}</span>
                    </span>
                    <span className="flex items-center gap-1 md:hidden"><Eye className="size-3.5" />{formatCount(a.view_count)}</span>
                    <span className="md:hidden">· {timeAgo(a.published_at || a.created_at)}</span>
                  </div>
                </div>
                <button aria-label="更多操作" onClick={(e) => { e.stopPropagation(); setSheetId(a.id); }} className="absolute right-0.5 top-1/2 grid size-10 -translate-y-1/2 place-items-center text-secondary-foreground/70 active:bg-muted/50 md:hidden"><MoreHorizontal className="size-[18px]" /></button>
              </article>
            )) : <EmptyState text="暂无文章" />}
            {pagination && pagination.totalPages > 1 ? (
              <div className="flex items-center justify-center gap-1.5 py-3.5">
                <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="上一页" className="grid size-8 place-items-center rounded-md border border-border bg-card disabled:opacity-40"><ChevronLeft className="size-4" /></button>
                {pageWindow(page, pagination.totalPages).map((n, i) => n === 'gap' ? <span key={`g${i}`} className="px-1 text-xs text-muted-foreground">…</span> : (
                  <button key={n} onClick={() => setPage(n)} className={cn('stat-num grid size-8 place-items-center rounded-md border text-xs', n === page ? 'border-primary bg-primary font-semibold text-white' : 'border-border bg-card hover:border-primary')}>{n}</button>
                ))}
                <button disabled={page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)} aria-label="下一页" className="grid size-8 place-items-center rounded-md border border-border bg-card disabled:opacity-40"><ChevronRight className="size-4" /></button>
              </div>
            ) : null}
          </div>
          {!query.isLoading && items.length ? <ListEnd /> : null}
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
        <div data-state={sheetPresence.state} className="overlay-anim fixed inset-0 z-[100] bg-black/40 md:hidden" onClick={() => setSheetId(null)}>
          <div data-state={sheetPresence.state} className="sheet-anim absolute inset-x-0 bottom-0 rounded-t-2xl bg-card p-2 pb-[max(1rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-muted" />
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
          </div>
        </div>
      ) : null}
      <ReportDialog open={reportId != null} onOpenChange={(v) => { if (!v) setReportId(null); }} targetId={reportId || 0} />
    </div>
  );
}