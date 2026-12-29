'use client';
/* 首页 / 社区聚合流：站点首页未被改成图文 / 文章等页面时使用。
   页面级入口见 page.tsx，它按后台「页面管理」的首页设置切换内容 */
import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useFollow } from '../use-reactions';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Check, Flame, LayoutGrid, PenLine, Plus, SquarePen, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/auth-provider';
import { useLoginDialog } from '@/components/site/login-dialog';
import { PostCard } from '@/components/post-card';
import { UserAvatar } from '@/components/user-avatar';
import { BannerGrid } from '@/components/site/banners';
import { MainBlocks, WidgetList, useMainBlocks, useSideBlocks } from '@/components/site/widgets';
import { StickySide } from '@/components/site/sticky-side';
import { BannerGridSkeleton, BlocksSkeleton, PostListSkeleton } from '@/components/skeletons';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ListEnd } from '@/components/empty-state';
import { BoardIcon } from '@/lib/board-icon';
import { useNearView } from '@/components/use-near-view';
import { Button } from '@/components/ui/button';
import { api, post } from '@/lib/client';
import type { Content, SiteInit } from '@/lib/types';
import { cn, formatCount } from '@/lib/utils';

interface HomeData {
  tags: SiteInit['tags'];
  banners: SiteInit['banners'];
  works: Content[];
  hot: Content[];
  stats: { contents: number };
}
interface Board { id: number; name: string; slug: string; icon?: string | null; description?: string | null; post_count: number; sub_count: number; subscribed: boolean }
type SortMode = 'latest' | 'following' | 'subscribed' | 'hot';

/* 首页 = 全站聚合流 + 社区（原 /forum 已合并至此）：
   板块 chips 与排序 Tab 正交可组合，状态写入 URL（?board=&sort=&featured=），可分享可回退 */
const SORTS: { key: SortMode; label: string }[] = [
  { key: 'latest', label: '全站' },
  { key: 'following', label: '关注' },
  { key: 'subscribed', label: '订阅' },
  { key: 'hot', label: '热门' },
];

export function HomeFeed() {
  return (
    <React.Suspense fallback={null}>
      <HomeFeedInner />
    </React.Suspense>
  );
}

function HomeFeedInner() {
  const { user, loading } = useAuth();
  const { openLogin } = useLoginDialog();
  const router = useRouter();
  const params = useSearchParams();
  const boardSlug = params.get('board') || '';
  const sort = (params.get('sort') as SortMode) || 'latest';
  const featuredOnly = params.get('featured') === '1';

  const [shift, setShift] = React.useState(0);
  const [quick, setQuick] = React.useState('');
  const [posting, setPosting] = React.useState(false);
  const toggleFollow = useFollow();
  const cache = useQueryClient();
  const composerRef = React.useRef<HTMLInputElement>(null);

  const home = useQuery({ queryKey: ['home'], queryFn: () => api<HomeData>('/home?view=widgets') });
  const boards = useQuery({ queryKey: ['forum-boards', user?.id], queryFn: () => api<Board[]>('/boards') });
  const boardList = boards.data || [];
  const strip = React.useRef<HTMLDivElement>(null);
  const activeBoard = boardList.find((b) => b.slug === boardSlug) || null;
  /* 选中板块 / 订阅 / 精华时只看帖子，其余情况保持全站聚合（图文/视频/文章/帖子） */
  const postScoped = Boolean(boardSlug) || sort === 'subscribed' || featuredOnly;

  const navigate = (nextBoard: string, nextSort: SortMode, nextFeatured = featuredOnly) => {
    const p = new URLSearchParams();
    if (nextBoard) p.set('board', nextBoard);
    if (nextSort !== 'latest') p.set('sort', nextSort);
    if (nextFeatured) p.set('featured', '1');
    const qs = p.toString();
    router.replace(qs ? `/?${qs}` : '/', { scroll: false });
  };
  const selectBoard = (slug: string) => navigate(slug, sort);
  const selectSort = (s: SortMode) => {
    if ((s === 'following' || s === 'subscribed') && !user) { openLogin('/'); return; }
    navigate(boardSlug, s);
  };
  const toggleFeatured = () => navigate(boardSlug, sort, !featuredOnly);

  const toggleSubscribe = async () => {
    if (!activeBoard) return;
    if (!user) { openLogin('/'); return; }
    await toggleFollow('board', activeBoard.id, !activeBoard.subscribed, (subscribed, count) => {
      cache.setQueryData<Board[]>(['forum-boards', user.id], current => current?.map(board =>
        board.id === activeBoard.id ? { ...board, subscribed, sub_count: count ?? Math.max(0,
          activeBoard.sub_count + Number(subscribed) - Number(activeBoard.subscribed)) } : board));
      if (count !== undefined) void cache.invalidateQueries({ queryKey: ['home-feed', 'subscribed'] });
    });
  };

  const feed = useInfiniteQuery({
    initialPageParam: 1,
    getNextPageParam: (last: { items: Content[]; pagination: { total:number; page:number; hasMore:boolean } }) => last.pagination.hasMore ? last.pagination.page + 1 : undefined,
    queryKey: ['home-feed', sort, boardSlug, featuredOnly, user?.id],
    queryFn: ({ pageParam }) => {
      const p = new URLSearchParams({ type: postScoped ? 'post' : 'all', limit: '10', page: String(pageParam) });
      if (sort === 'following') p.set('feed', 'following');
      else if (sort === 'subscribed') p.set('feed', 'subscribed');
      else if (sort === 'hot') p.set('sort', 'hot');
      if (boardSlug) p.set('board', boardSlug);
      if (featuredOnly) p.set('featured', '1');
      return api<{ items: Content[]; pagination: { total: number; page: number; hasMore: boolean } }>(`/contents?${p.toString()}`);
    },
    enabled: !loading && ((sort !== 'following' && sort !== 'subscribed') || Boolean(user)),
  });
  const items = feed.data?.pages.flatMap(p => p.items) || [];
  const total = feed.data?.pages[0].pagination?.total;

  const creatorsView = useNearView<HTMLDivElement>();
  const creators = useQuery({ queryKey: ['forum-active-creators'], queryFn: () => api<{ window: string; items: { id: number; fur_id: string; nickname: string; avatar: string | null; role: string; post_count: number }[] }>('/creators/active'), enabled: creatorsView.near });
  const sideBlocksCtx = { home: home.data, shuffle: shift, onShuffle: () => setShift((s) => s + 1) };
  const homeSideBlocks = useSideBlocks('home');
  const homeMainBlocks = useMainBlocks('home');
  /* 首屏（首页聚合 + 板块 + 首屏 feed）全部落地前整页纯骨架，刷新不混排真实 chips / 页签 / 发布框 */
  const booted = React.useRef(false);
  const feedSettled = Boolean(feed.data) || feed.isError || ((sort === 'following' || sort === 'subscribed') && !user);
  if (home.isFetched && boards.isFetched && !loading && feedSettled) booted.current = true;

  const showFeed = booted.current;
  React.useEffect(() => {
    const rail = strip.current;
    const selected = rail?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!rail || !selected) return;
    const offset = selected.getBoundingClientRect().left - rail.getBoundingClientRect().left;
    if (offset < 0 || offset + selected.offsetWidth > rail.clientWidth) {
      rail.scrollLeft += offset - (rail.clientWidth - selected.offsetWidth) / 2;
    }
  }, [boardSlug, showFeed, boardList.length]);

  const quickPublish = async () => {
    if (loading) return;
    if (!user) { openLogin('/'); return; }
    const text = quick.trim();
    if (!text) return toast.error('先写点什么吧');
    setPosting(true);
    try {
      const item = await post<Content>('/contents', { type: 'post', title: text.slice(0, 60), content: `<p>${text.replace(/</g, '&lt;')}</p>`, boardId: activeBoard?.id || null });
      toast.success('发布成功');
      setQuick('');
      feed.refetch();
      if (item?.id) router.push(`/detail/${item.id}`);
    } catch (e) { toast.error((e as Error).message); }
    finally { setPosting(false); }
  };
  const focusComposer = () => {
    if (!user && !composerRef.current?.offsetWidth) {
      openLogin(activeBoard ? `/publish/post?board=${activeBoard.slug}` : '/publish/post');
      return;
    }
    composerRef.current?.focus();
    composerRef.current?.scrollIntoView({ block: 'center' });
  };

  if (!booted.current) {
    return (
      <div className="page-wrap community py-4" aria-busy="true" aria-label="正在加载社区内容">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0">
            <BannerGridSkeleton />
            <div className="board-strip mt-3 flex items-center gap-2 overflow-hidden rounded-lg border border-border bg-card px-3 py-2.5">
              {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-[30px] w-16 shrink-0 rounded-full" />)}
            </div>
            <div className="tab-row animate-rise mt-3 bg-card px-3">
              {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="my-2.5 h-4 w-10 shrink-0" />)}
              <Skeleton className="ml-auto h-6 w-14 shrink-0 rounded-full" />
            </div>
            <div className={cn('quick-post card-surface mt-3 flex items-center gap-2.5 p-3', !user && 'hidden')}>
              <Skeleton className="size-[34px] shrink-0 rounded-full" />
              <Skeleton className="h-9 min-w-0 flex-1" />
              <Skeleton className="size-9 shrink-0" />
              <Skeleton className="h-9 w-16 shrink-0" />
            </div>
            {homeMainBlocks.length ? <div className="mt-3"><BlocksSkeleton blocks={homeMainBlocks} /></div> : null}
            <div className="trend-strip card-surface mt-3 flex min-h-11 items-center gap-2 overflow-hidden px-3 py-2.5">
              <Skeleton className="size-4 shrink-0" />
              <Skeleton className="h-3 w-16" />
              {[1, 2, 3].map((i) => <Skeleton key={i} className="h-5 w-12 rounded-sm" />)}
            </div>
            <div className="feed-list mt-3"><PostListSkeleton count={3} /></div>
          </div>
          <StickySide className="hidden space-y-3 lg:sticky lg:block lg:self-start">
            <div className="card-surface p-4">
              <div className="flex items-center justify-between">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-2.5 w-12" />
              </div>
              <div className="mt-3 space-y-2.5">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="flex items-center gap-2">
                    <Skeleton className="h-3 w-3 shrink-0" />
                    <Skeleton className="size-[26px] shrink-0 rounded-full" />
                    <Skeleton className="h-3 min-w-0 flex-1" />
                    <Skeleton className="h-2.5 w-8 shrink-0" />
                  </div>
                ))}
              </div>
            </div>
            <BlocksSkeleton blocks={homeSideBlocks} />
          </StickySide>
        </div>
      </div>
    );
  }

  return (
    <div className="page-wrap community py-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          <BannerGrid banners={home.data?.banners || []} fallback={home.data?.works || []} loading={home.isLoading} />

          {/* 板块导航（原社区页）：紧凑 chips + 真实帖子数 */}
          {boardList.length || boardSlug ? <div ref={strip} role="group" aria-label="选择板块" className="board-strip no-scrollbar animate-rise mt-3 flex items-center gap-2 overflow-x-auto rounded-lg border border-border bg-card px-3 py-2.5">
            <button aria-pressed={!boardSlug} onClick={() => selectBoard('')} className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-colors', !boardSlug ? 'border-primary/40 bg-primary/10 font-medium text-primary' : 'border-border text-muted-foreground hover:border-primary/40 hover:text-foreground')}>
              <LayoutGrid className="size-3.5" />全部
            </button>
            {boardList.map((b) => (
              <button key={b.id} aria-pressed={boardSlug === b.slug} onClick={() => selectBoard(boardSlug === b.slug ? '' : b.slug)} className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-colors', boardSlug === b.slug ? 'border-primary/40 bg-primary/10 font-medium text-primary' : 'border-border text-muted-foreground hover:border-primary/40 hover:text-foreground')}>
                <BoardIcon icon={b.icon} name={b.name} slug={b.slug} className="size-3.5" />
                <span className="max-w-[50vw] truncate">{b.name}</span>
                <span className={cn('stat-num text-[10px]', boardSlug === b.slug ? 'text-primary/70' : 'text-muted-foreground/70')}>{formatCount(b.post_count)}</span>
              </button>
            ))}
          </div> : null}

          {/* 当前板块上下文：简介 / 订阅 */}
          {activeBoard ? (
            <section aria-label="当前板块" className="board-info card-surface mt-3">
              <div className="flex min-w-0 items-center gap-2">
                <BoardIcon icon={activeBoard.icon} name={activeBoard.name} slug={activeBoard.slug} className="size-4 shrink-0 text-primary" />
                <h2 className="truncate text-[15px] font-semibold" title={activeBoard.name}>{activeBoard.name}</h2>
              </div>
              {activeBoard.description ? <p className="board-about text-[13px] text-secondary-foreground">{activeBoard.description}</p> : null}
              <span className="board-count stat-num text-xs text-muted-foreground">{formatCount(activeBoard.post_count)} 篇帖子 · {formatCount(activeBoard.sub_count)} 人订阅</span>
              <button className="board-subscribe grid min-h-11 place-items-center px-1 disabled:opacity-60" aria-pressed={activeBoard.subscribed} onClick={toggleSubscribe}>
                <span className={cn('inline-flex h-8 items-center gap-1 rounded-xl px-3 text-[13px] font-medium', activeBoard.subscribed ? 'bg-muted text-secondary-foreground' : 'bg-accent text-primary-ink')}>
                  {activeBoard.subscribed ? <><Check className="size-3.5" />已订阅</> : <><Plus className="size-3.5" />订阅</>}
                </span>
              </button>
              <button aria-label="退出板块" onClick={() => selectBoard('')} className="board-exit grid size-11 place-items-center rounded-full text-muted-foreground active:bg-muted"><X className="size-[18px]" /></button>
            </section>
          ) : null}

          {/* 排序 Tab：全站/关注/订阅/热门 + 精华开关 */}
          <div className="tab-row animate-rise mt-3 bg-card px-3">
            {SORTS.map((s) => (
              <button key={s.key} aria-pressed={sort === s.key} onClick={() => selectSort(s.key)} className={cn('tab-item', sort === s.key && 'tab-item-active')}>{s.label}</button>
            ))}
            <button aria-pressed={featuredOnly} onClick={toggleFeatured} className={cn('featured-toggle ml-auto inline-flex shrink-0 items-center gap-1 self-center rounded-full border px-2.5 py-1 text-[11px] transition-colors max-md:py-1.5', featuredOnly ? 'border-amber-400/60 bg-amber-400/10 font-medium text-amber-600' : 'border-border text-muted-foreground hover:border-amber-400/50 hover:text-amber-600')}>
              <Award className="size-3" />精华
            </button>
            {total ? <span className="stat-num shrink-0 self-center pl-2 max-md:hidden text-[11px] text-muted-foreground">{formatCount(total)} {postScoped ? '篇帖子' : '条内容'}</span> : null}
          </div>

          {/* 快捷发布：自动归属当前板块，可进完整编辑器 */}
          <div className={cn('quick-post card-surface mt-3 flex items-center gap-2.5 p-3', !user && 'hidden')}>
            <UserAvatar user={user} size={34} />
            <input ref={composerRef} value={quick} onChange={(e) => setQuick(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) quickPublish(); }} placeholder={activeBoard ? `在「${activeBoard.name}」发一帖…` : '来说点什么吧...'} className="h-9 min-w-0 flex-1 rounded-md border border-transparent bg-muted px-3 text-[13px] outline-none focus:border-primary/40 focus:bg-card" />
            <Link href={activeBoard ? `/publish/post?board=${activeBoard.slug}` : '/publish/post'} title="完整编辑器（图片 / 排版 / 话题）" className="grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-primary"><SquarePen className="size-4" /></Link>
            <Button size="sm" onClick={quickPublish} disabled={posting || !quick.trim()}><PenLine className="size-3.5" />发布</Button>
          </div>

          <MainBlocks page="home" ctx={sideBlocksCtx} className="mt-3" />
          {home.data?.tags?.length ? <div className="trend-strip no-scrollbar card-surface mt-3 flex flex-wrap items-center gap-2 px-3 py-2.5">
            <Flame className="size-4 text-primary" />
            <span className="text-xs text-muted-foreground">热门话题</span>
            {(home.data?.tags || []).slice(0, 5).map((tag) => <Link key={tag.id} href={`/tag/${tag.id}`} className="chip hover:text-primary">#{tag.name}</Link>)}
            {postScoped && <span className="stat-num ml-auto text-[10px] text-muted-foreground">{formatCount(home.data?.stats.contents || 0)} 条内容</span>}
          </div> : null}
          <div className="feed-list mt-3 space-y-3" aria-busy={feed.isFetching}>
            {feed.isLoading && !items.length ? <PostListSkeleton count={3} /> : feed.isError && !items.length ? (
              <div role="alert" className="card-surface py-8 text-center">
                <p className="mb-3">内容加载失败</p>
                <Button variant="outline" className="min-h-11" onClick={() => void feed.refetch()}>重试</Button>
              </div>
            ) : items.length ? items.map((content) => <PostCard key={content.id} content={content} />) : (sort === 'following' || sort === 'subscribed') && !user ? (
              <div className="text-center">
                <EmptyState text={sort === 'following' ? '登录后可以看你关注的人发的内容' : '登录后可以订阅板块，汇总查看它们的帖子'} imgClass="h-24" />
                {!loading ? <Button size="sm" className="-mt-4" onClick={() => openLogin('/')}>去登录</Button> : null}
              </div>
            ) : sort === 'following' ? (
              <div className="text-center">
                <EmptyState text="关注的人最近没有发帖" imgClass="h-24" />
                <Button variant="outline" size="sm" className="-mt-4" onClick={() => selectSort('hot')}>先看看热门</Button>
              </div>
            ) : sort === 'subscribed' ? (
              <div className="text-center">
                <EmptyState text={featuredOnly ? '订阅的板块里还没有精华帖' : '还没有订阅板块，或订阅的板块暂无帖子'} imgClass="h-24" />
                <Button variant="outline" size="sm" className="-mt-4" onClick={() => navigate('', 'latest')}>去逛逛板块</Button>
              </div>
            ) : (
              <div className="text-center">
                <EmptyState text={featuredOnly ? '这里还没有精华帖' : activeBoard ? `「${activeBoard.name}」还没有帖子` : '这里还没有内容'} imgClass="h-24" />
                <Button variant="outline" size="sm" className="-mt-4" onClick={focusComposer}><PenLine className="size-3.5" />来发第一帖</Button>
              </div>
            )}
          </div>
          {feed.hasNextPage ? (
            <button disabled={feed.isFetchingNextPage} onClick={() => void feed.fetchNextPage()} className="card-surface mt-4 min-h-11 w-full py-2.5 text-sm text-secondary-foreground hover:text-primary">{feed.isFetchingNextPage ? '加载中…' : feed.isFetchNextPageError ? '加载失败，点击重试' : '加载更多'}</button>
          ) : items.length ? <div className="pt-3"><ListEnd /></div> : null}

        </div>
        <StickySide className="hidden space-y-3 lg:sticky lg:block lg:self-start">
          {/* 活跃创作者（原社区页侧栏）：滚到附近才拉数据 */}
          <div ref={creatorsView.ref} className="card-surface p-4">
            <div className="flex items-center justify-between">
              {creators.isPending ? (
                <>
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-2.5 w-12" />
                </>
              ) : (
                <>
                  <h3 className="inline-flex items-center gap-1.5 text-[13px] font-semibold"><Users className="size-3.5 text-primary" />活跃创作者</h3>
                  <span className="text-[10px] text-muted-foreground">{creators.data?.window === 'all' ? '累计发帖' : '近 30 天'}</span>
                </>
              )}
            </div>
            <div className="mt-3 space-y-2.5">
              {creators.isPending ? [1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="flex items-center gap-2">
                  <Skeleton className="h-3 w-3 shrink-0" />
                  <Skeleton className="size-[26px] shrink-0 rounded-full" />
                  <Skeleton className="h-3 min-w-0 flex-1" />
                  <Skeleton className="h-2.5 w-8 shrink-0" />
                </div>
              )) : (creators.data?.items || []).map((u, i) => (
                <Link key={u.id} href={`/furid/${u.fur_id}`} className="flex items-center gap-2">
                  <span className={cn('w-3 shrink-0 text-xs font-bold', i < 3 ? 'text-primary' : 'text-muted-foreground')}>{i + 1}</span>
                  <UserAvatar user={u as any} size={26} />
                  <span className="min-w-0 flex-1 truncate text-xs hover:text-primary">{u.nickname}</span>
                  <span className="stat-num shrink-0 text-[10px] text-muted-foreground">{formatCount(u.post_count)} 篇</span>
                </Link>
              ))}
              {!creators.isPending && !creators.data?.items?.length ? <p className="text-[11px] text-muted-foreground">暂无内容</p> : null}
            </div>
          </div>
          <WidgetList page="home" region="side" ctx={sideBlocksCtx} />
        </StickySide>
      </div>
    </div>
  );
}
