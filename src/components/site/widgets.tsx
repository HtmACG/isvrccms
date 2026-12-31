'use client';
import { contentHref } from '@/lib/content-path';
import { CommentCount } from '@/components/comment-count';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';
import { Activity, MessageCircle, RefreshCw, Search } from 'lucide-react';
import type { useListSearch } from '@/components/use-list-navigation';
import { useSite } from '@/components/site-provider';
import { UserAvatar } from '@/components/user-avatar';
import { Button } from '@/components/ui/button';
import { TocCard, type TocItem } from '@/components/rich-content';
import { api } from '@/lib/client';
import type { Content, User } from '@/lib/types';
import { cn, formatCount, formatDate, timeAgo } from '@/lib/utils';
import { blockOption, defaultLayout, regionBlocks, type BlockItem, type BlockRegion, type PageLayout } from '@/lib/blocks';
import { WidgetRowsSkeleton } from '@/components/skeletons';
import { useNearView } from '@/components/use-near-view';
import { Skeleton } from '@/components/ui/skeleton';
import { MediaImage } from '@/components/media-image';
import { renderCommentContent } from '@/components/comment-emoji';

export interface WidgetCtx {
  content?: Content | null;
  related?: Content[];
  toc?: TocItem[];
  authorProfile?: { user?: User; articles?: Content[]; contents?: Content[] } | null;
  onReport?: () => void;
  search?: ReturnType<typeof useListSearch>;
  tag?: string;
  onTag?: (slug: string) => void;
  home?: { hot: Content[]; works: Content[] } | null;
}

/** 读取某页面的积木布局；未配置时回落到默认布局 */
export function usePageLayout(page: string): PageLayout {
  const site = useSite();
  return React.useMemo(() => site?.blocks?.[page] || defaultLayout(page), [site?.blocks, page]);
}

export function useSideBlocks(page: string) {
  const layout = usePageLayout(page);
  return React.useMemo(() => regionBlocks(layout, 'side'), [layout]);
}

export function useMainBlocks(page: string) {
  const layout = usePageLayout(page);
  return React.useMemo(() => regionBlocks(layout, 'main'), [layout]);
}

/** 渲染某个区域的积木（顺序即后台拖拽后的顺序） */
export function WidgetList({ page, region, ctx }: { page: string; region: BlockRegion; ctx?: WidgetCtx }) {
  const layout = usePageLayout(page);
  const blocks = regionBlocks(layout, region);
  if (!blocks.length) return null;
  return <>{blocks.map((block) => <Widget key={block.id} block={block} siblings={blocks} ctx={ctx} />)}</>;
}

/** 主栏内联积木：有内容时自动带上间距，避免空占位 */
export function MainBlocks({ page, ctx, className }: { page: string; ctx?: WidgetCtx; className?: string }) {
  const layout = usePageLayout(page);
  if (!regionBlocks(layout, 'main').length) return null;
  return (
    <div className={cn('space-y-3', className)}>
      <WidgetList page={page} region="main" ctx={ctx} />
    </div>
  );
}

function Widget({ block, siblings, ctx }: { block: BlockItem; siblings: BlockItem[]; ctx?: WidgetCtx }) {
  switch (block.type) {
    case 'search': return <SearchWidget block={block} ctx={ctx} />;
    case 'hot-articles': return <Deferred><MediaRanking block={block} type="article" /></Deferred>;
    case 'hot-posts': return <Deferred><HotPostsWidget block={block} siblings={siblings} /></Deferred>;
    case 'videos': return <Deferred><MediaRanking block={block} type="video" /></Deferred>;
    case 'recent-comments': return <Deferred><RecentCommentsWidget block={block} /></Deferred>;
    case 'tags': return <Deferred><TagsWidget block={block} ctx={ctx} /></Deferred>;
    case 'toc': return <TocWidget block={block} ctx={ctx} />;
    case 'author': return <AuthorWidget block={block} ctx={ctx} />;
    case 'related': return <RelatedWidget block={block} ctx={ctx} />;
    case 'report': return <ReportWidget block={block} ctx={ctx} />;
    case 'live': return <Deferred><LiveWidget block={block} /></Deferred>;
    case 'active-users': return <Deferred><ActiveUsersWidget block={block} /></Deferred>;
    case 'random': return <Deferred><RandomWidget block={block} siblings={siblings} home={ctx?.home} /></Deferred>;
    case 'announcement': return <AnnouncementWidget />;
    case 'stats': return <StatsWidget block={block} />;
    case 'links': return <Deferred><LinksWidget block={block} /></Deferred>;
    default: return null;
  }
}

/* 首屏以下的积木滚到附近才挂载发请求；首屏内的积木 IntersectionObserver 立即触发，体验不变 */
function Deferred({ children }: { children: React.ReactNode }) {
  const { ref, near } = useNearView<HTMLDivElement>();
  return (
    <div ref={ref} style={near ? undefined : { minHeight: 168 }}>
      {near ? children : null}
    </div>
  );
}

/* ---------------------------------- 通用外壳 ---------------------------------- */

function Shell({ title, extra, children, className, bodyClassName, loading = false }: { title?: string; extra?: React.ReactNode; children: React.ReactNode; className?: string; bodyClassName?: string; loading?: boolean }) {
  return (
    <div className={cn('card-surface p-3.5', className)}>
      {loading ? (
        /* 行骨架期间标题 / 角标也用骨架条，保证加载态纯净 */
        <div className="mb-2.5 flex items-center gap-1.5 pb-1">
          <Skeleton className="h-[18px] w-16" />
          {extra ? <Skeleton className="ml-auto h-2.5 w-8" /> : null}
        </div>
      ) : title ? (
        <div className="mb-2.5 flex items-center gap-1.5 pb-1">
          <h3 className="min-w-0 text-base font-semibold [overflow-wrap:anywhere]">{title}</h3>
          {extra ? <div className="ml-auto flex shrink-0 items-center gap-1 text-xs">{extra}</div> : null}
        </div>
      ) : null}
      <div className={bodyClassName}>{children}</div>
    </div>
  );
}

/* ---------------------------------- 搜索 ---------------------------------- */

function SearchWidget({ block, ctx }: { block: BlockItem; ctx?: WidgetCtx }) {
  const router = useRouter();
  const site = useSite();
  const [q, setQ] = React.useState('');
  const placeholder = blockOption(block, 'placeholder', '') || (ctx?.search ? '搜索本页内容' : '搜索文章 / 内容');
  const showButton = blockOption(block, 'showButton', true);
  /* 站点配置未就绪时先占位，避免刷新骨架期混入真实输入框 / 按钮 */
  if (!site) {
    return (
      <div className="card-surface p-3.5">
        <div className="flex gap-2">
          <Skeleton className="h-9 min-w-0 flex-1" />
          <Skeleton className="h-9 w-[60px] shrink-0" />
        </div>
      </div>
    );
  }
  return (
    <Shell className="p-3.5">
      <form
        onSubmit={(e) => {
          if (ctx?.search) return ctx.search.submit(e);
          e.preventDefault();
          const keyword = q.trim();
          if (keyword) router.push(`/search?q=${encodeURIComponent(keyword)}`);
        }}
        className="flex gap-2"
      >
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input {...(ctx?.search?.input ?? { value: q, onChange: e => setQ(e.target.value) })} placeholder={placeholder} className="h-9 w-full rounded-md border border-border bg-muted/50 pl-8 pr-3 text-xs outline-none focus:border-primary/40 focus:bg-card" />
        </div>
        {showButton ? <Button type="submit" size="sm" className="h-9 shrink-0 px-3">搜索</Button> : null}
      </form>
    </Shell>
  );
}

/* ---------------------------------- 列表 ---------------------------------- */

/** 按排序生成默认标题：热门文章 / 最新文章 / 最多喜欢文章 */
function listTitle(block: BlockItem, base: string) {
  if (block.title) return block.title;
  const sort = block.sort || 'hot';
  if (sort === 'latest') return `最新${base}`;
  if (sort === 'liked') return `最多喜欢${base}`;
  return `热门${base}`;
}

// 两张卡片共用同一页查询。榜单只取前 N 条，其余条目留给推荐，换批无需再次请求。
function postListQuery(ranking: BlockItem | undefined, siblings: BlockItem[]) {
  const reserve = Math.max(0, ...siblings.filter(b => b.type === 'random').map(b =>
    (b.limit || 5) * (blockOption(b, 'showShuffle', true) ? 3 : 1)));
  const limit = (ranking ? ranking.limit || 5 : 0) + reserve;
  const sort = ranking?.sort || 'hot';
  const type = ranking ? 'post' : 'all';
  return {
    queryKey: ['widget-posts', type, sort, limit],
    queryFn: () => api<{ items: Content[] }>(`/contents?type=${type}&sort=${sort}&page=1&limit=${limit}`),
    staleTime: 60_000,
  };
}

function PostMeta({ item, author = true, comments = true, time = false, views = false }: {
  item: Content; author?: boolean; comments?: boolean; time?: boolean; views?: boolean;
}) {
  const site = useSite();
  const showComments = comments && site?.features.comment !== false;
  if (!author && !showComments && !time && !views) return null;
  return (
    <span className="mt-1 flex min-w-0 items-center gap-2 text-xs leading-4 text-muted-foreground">
      {author && <span className="truncate">{item.author?.nickname || '匿名'}</span>}
      {time && <span className="shrink-0">{timeAgo(item.published_at || item.created_at)}</span>}
      {views && <span className="stat-num shrink-0">{formatCount(item.view_count)} {item.type === 'video' ? '播放' : '浏览'}</span>}
      {showComments && <span className="stat-num ml-auto inline-flex shrink-0 items-center gap-1">
        <MessageCircle aria-hidden className="size-3" /><CommentCount item={item} /><span className="sr-only"> 条评论</span>
      </span>}
    </span>
  );
}

function MediaRanking({ block, type }: { block: BlockItem; type: 'article' | 'video' }) {
  const limit = block.limit || 6;
  const sort = block.sort || 'hot';
  const query = useQuery({
    queryKey: [type === 'article' ? 'widget-hot-articles' : 'widget-videos', sort, limit],
    queryFn: () => api<{ items: Content[] }>(`/contents?type=${type}&sort=${sort}&page=1&limit=${limit}`),
    staleTime: 60_000,
  });
  return <StoryRanking block={block} label={type === 'article' ? '文章' : '视频'} limit={limit} query={query} />;
}

function HotPostsWidget({ block, siblings }: { block: BlockItem; siblings: BlockItem[] }) {
  const query = useQuery(postListQuery(block, siblings));
  return <StoryRanking block={block} label="帖子" limit={block.limit || 5} query={query} />;
}

function RankMark({ n }: { n: number }) {
  return n <= 3
    ? <img src={`/old/rank-${n}.svg`} alt={`第${n}名`} className="h-5 w-[18px] shrink-0" />
    : <span className="stat-num grid size-5 shrink-0 place-items-center rounded-[5px] bg-muted text-xs font-semibold text-muted-foreground">{n}</span>;
}

function StoryRanking({ block, label, limit, query }: {
  block: BlockItem; label: string; limit: number;
  query: Pick<UseQueryResult<{ items: Content[] }>, 'data' | 'isLoading' | 'isError' | 'refetch'>;
}) {
  const rows = query.data?.items.slice(0, limit) || [];
  const showRank = blockOption(block, 'showRank', true);
  const time = blockOption(block, 'showTime', true);
  const views = block.type === 'videos' && blockOption(block, 'showViews', true);
  const post = block.type === 'hot-posts';
  return (
    <Shell title={listTitle(block, label)} loading={query.isLoading} className="sidebar-stories">
      {query.isLoading ? <WidgetRowsSkeleton rows={limit} variant="post" /> : rows.length ? (
        <ol className="space-y-2.5">
          {rows.map((item, i) => (
            <li key={item.id}>
              <Link href={contentHref(item)} className="sidebar-story group">
                {showRank && <RankMark n={i + 1} />}
                <span className="min-w-0 flex-1">
                  <span className="sidebar-title">{item.title || item.summary || '无标题'}</span>
                  <PostMeta item={item} author={post && blockOption(block, 'showAuthor', true)}
                    comments={post && blockOption(block, 'showComments', true)} time={block.type !== 'videos' && time} views={views} />
                </span>
              </Link>
            </li>
          ))}
        </ol>
      ) : query.isError ? (
        <button type="button" className="min-h-11 w-full text-sm text-primary-ink" onClick={() => void query.refetch()}>加载失败，点击重试</button>
      ) : <p className="py-3 text-center text-sm text-muted-foreground">暂无{label}</p>}
    </Shell>
  );
}

function RecentCommentsWidget({ block }: { block: BlockItem }) {
  const site = useSite();
  const limit = block.limit || 6;
  const showAvatar = blockOption(block, 'showAvatar', true);
  const showName = blockOption(block, 'showName', true);
  const showTime = blockOption(block, 'showTime', true);
  const showContent = blockOption(block, 'showContent', true);
  const showSource = blockOption(block, 'showSource', true);
  const q = useQuery({
    queryKey: ['widget-recent-comments', limit],
    queryFn: () => api<{ id: number; content: string; created_at: string; content_id: number; content_title: string; content_type: string; content_slug: string | null; author: User }[]>(`/comments/recent?limit=${limit}`),
    enabled: site?.features.comment !== false,
    staleTime: 30_000,
  });
  const rows = q.data || [];
if (site?.features.comment === false) return null;
  if (q.isLoading) return <Shell title={block.title || '最近评论'} loading><WidgetRowsSkeleton rows={limit} variant="comment" /></Shell>;
  if (!rows.length) return null;
  const href = (c: { content_type: string; content_id: number; content_slug: string | null }) =>
    c.content_type === 'article' ? `/article/${c.content_slug || c.content_id}` : c.content_type === 'work' ? `/work/${c.content_id}` : c.content_type === 'video' ? `/video/${c.content_id}` : `/detail/${c.content_id}`;
  /* 参考样式：头像+昵称+右对齐日期 一行，下方整宽软蓝圆角气泡，
     气泡顶部左上倒三角尾巴尖端向上对正头像；表情按行内小图真实渲染。
     头像 / 用户名 / 时间 / 内容 / 来源均可在后台「设置」弹窗里单独开关 */
  const md = (s: string) => { const d = new Date(s); return `${d.getMonth() + 1}月${d.getDate()}日`; };
  return (
<Shell title={block.title || '最近评论'}>
      {rows.map((c) => (
        <Link key={c.id} href={href(c)} className="block border-b border-border/60 py-3.5 last:border-0">
          {showAvatar || showName || showTime ? (
            <span className="flex items-center gap-2">
              {showAvatar ? <UserAvatar user={c.author} size={32} /> : null}
              {showName ? <b className="min-w-0 flex-1 truncate text-[13px] font-medium">{c.author?.nickname || '匿名用户'}</b> : <span className="flex-1" />}
              {showTime ? <span className="shrink-0 text-[11px] text-muted-foreground/70">{md(c.created_at)}</span> : null}
            </span>
          ) : null}
          {showContent ? (
            <span className="comment-bubble mt-2 text-xs leading-5 text-foreground/80">
              <span className="line-clamp-2 block">{renderCommentContent(c.content, 'sm', { plainMention: true, inlineSticker: true })}</span>
            </span>
          ) : null}
          {showSource ? <span className="mt-1.5 line-clamp-1 block text-[11px] text-muted-foreground/70">评论于《{c.content_title || '未命名内容'}》</span> : null}
        </Link>
      ))}
    </Shell>
  );
}

function TagsWidget({ block, ctx }: { block: BlockItem; ctx?: WidgetCtx }) {
  const site = useSite();
  const count = blockOption(block, 'count', 0);
  const showHash = blockOption(block, 'showHash', true);
  const tags = count > 0 ? (site?.tags || []).slice(0, count) : site?.tags || [];
  return (
    <Shell title={block.title || '标签'} loading={!site}>
      <div className="flex flex-wrap gap-1.5">
        {!site ? Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-6 w-14 rounded-sm" />) : tags.length ? tags.map((t) => (
          ctx?.onTag ? (
            <button key={t.id} onClick={() => ctx.onTag!(ctx.tag === t.slug ? '' : t.slug)} className={cn('rounded-sm border px-2.5 py-1 text-xs transition-colors', ctx.tag === t.slug ? 'border-primary bg-accent text-primary' : 'border-border bg-muted text-muted-foreground hover:border-primary')}>{showHash ? '# ' : ''}{t.name}</button>
          ) : (
            <Link key={t.id} href={`/tag/${t.id}`} className="rounded-sm border border-border bg-muted px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary hover:text-primary">{showHash ? '# ' : ''}{t.name}</Link>
          )
        )) : <p className="flex items-center gap-1.5 py-1 text-xs text-muted-foreground/70"><img src="/brand/small/mascot-head.webp" alt="" className="h-6 w-auto" />暂无标签</p>}
      </div>
    </Shell>
  );
}

/* ---------------------------------- 文章详情 ---------------------------------- */

function TocWidget({ block, ctx }: { block: BlockItem; ctx?: WidgetCtx }) {
  const toc = ctx?.toc || [];
  if (!toc.length) return null;
  // 手机端正文上方已有折叠目录，侧栏目录只在桌面显示，避免重复
  return <div className="hidden lg:block"><TocCard toc={toc} title={block.title || '目录'} /></div>;
}

function AuthorWidget({ block, ctx }: { block: BlockItem; ctx?: WidgetCtx }) {
  const author = ctx?.content?.author;
  if (!author) return null;
  const showBio = blockOption(block, 'showBio', true);
  const showStats = blockOption(block, 'showStats', true);
  const showRecent = blockOption(block, 'showRecent', true);
  const recentCount = blockOption(block, 'recentCount', 3);
  const profile = ctx?.authorProfile;
  const stats = profile?.user?.stats ?? author.stats;
  const joined = formatDate(profile?.user?.created_at || author.created_at);
  const recent = showRecent ? ((profile?.articles?.length ? profile.articles : profile?.contents) || []).slice(0, recentCount) : [];
  return (
    <Shell className="p-4">
      <div className="flex items-center gap-3">
        <UserAvatar user={author} size={48} link badges />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <Link href={`/furid/${author.fur_id}`} className="truncate text-sm font-semibold hover:text-primary">{author.nickname}</Link>
          </div>
          {showBio ? <p className="mt-0.5 line-clamp-2 text-xs leading-4 text-muted-foreground">{author.bio || '这个人很神秘，什么都没有写'}</p> : null}
        </div>
      </div>
      {joined && <p className="mt-2 text-xs text-muted-foreground">加入于 {joined}</p>}
      {showStats && stats ? (
        <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
          {([['发布', stats.posts], ['粉丝', stats.followers], ['关注', stats.following]] as const).map(([label, count]) =>
            count != null && <div key={label}><b className="stat-num block text-sm font-semibold">{formatCount(count)}</b><span className="text-muted-foreground">{label}</span></div>)}
        </div>
      ) : null}
      {recent.length ? (
        <div className="mt-3 border-t border-border pt-3">
          <h4 className="mb-2 text-xs font-semibold text-muted-foreground">最近发布</h4>
          <div className="space-y-2">
            {recent.map((w) => (
              <Link key={w.id} href={contentHref(w)} className="sidebar-story group items-center">
                {w.cover || w.images?.[0] ? (
                  <span className="h-9 w-12 shrink-0 overflow-hidden rounded-sm bg-muted">
                    <MediaImage src={w.cover || w.images[0]} alt="" loading="lazy" compact sizes="48px" className="size-full object-cover" />
                  </span>
                ) : null}
                <span className="min-w-0 flex-1">
                  <span className="sidebar-title">{w.title || '无标题'}</span>
                  <PostMeta item={w} author={false} comments={false} views />
                </span>
              </Link>
            ))}
          </div>
        </div>
      ) : null}
    </Shell>
  );
}

function RelatedWidget({ block, ctx }: { block: BlockItem; ctx?: WidgetCtx }) {
  const rows = (ctx?.related || []).slice(0, block.limit || 6);
  const showAuthor = blockOption(block, 'showAuthor', true);
  const showViews = blockOption(block, 'showViews', true);
  if (!rows.length) return null;
  return (
    <Shell title={block.title || '相关推荐'}>
      <div className="space-y-3">
        {rows.map((item) => (
          <Link key={item.id} href={contentHref(item)} className="sidebar-story">
            <span className="min-w-0 flex-1">
              <span className="sidebar-title">{item.title || item.summary || '无标题'}</span>
              <PostMeta item={item} author={showAuthor} comments={false} views={showViews} />
            </span>
          </Link>
        ))}
      </div>
    </Shell>
  );
}

function ReportWidget({ block, ctx }: { block: BlockItem; ctx?: WidgetCtx }) {
  if (!ctx?.onReport) return null;
  const text = blockOption(block, 'text', '');
  return (
    <div className="card-surface p-4 text-xs leading-6 text-muted-foreground">
      {text || '发现违规内容？'}<button className="text-primary" onClick={ctx.onReport}>举报该内容</button>{text ? '' : '，我们会尽快处理。'}
    </div>
  );
}

/* ---------------------------------- 通用小工具 ---------------------------------- */

const FEED_VERB: Record<string, string> = { like: '喜欢了', follow: '关注了', comment: '评论了', post: '发布了' };

function LiveWidget({ block }: { block: BlockItem }) {
  const limit = block.limit || 6;
  const showAvatar = blockOption(block, 'showAvatar', true);
  const showTime = blockOption(block, 'showTime', true);
  const q = useQuery({ queryKey: ['widget-activities', limit], queryFn: () => api<any[]>('/activities'), staleTime: 30_000 });
  const items = (q.data || []).slice(0, limit);
  return (
    <Shell title={block.title || '社区动态'} loading={q.isLoading}>
      {q.isLoading ? <WidgetRowsSkeleton rows={limit} variant="avatar" /> : items.length ? (
        <div className="space-y-3">
          {items.map((it, i) => {
            const inner = (
              <>
                {showAvatar ? <UserAvatar user={it.actor} size={36} /> : null}
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-xs"><span className="truncate font-medium">{it.actor?.nickname || '神秘用户'}</span>{showTime ? <span className="ml-auto shrink-0 text-xs text-muted-foreground">{timeAgo(it.at)}</span> : null}</p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{FEED_VERB[it.type] || '互动了'} <b className="font-medium text-foreground/80">{it.type === 'post' ? '一条新帖子' : `${it.target_name || '的内容'}${it.type === 'follow' ? '' : ' 的内容'}`}</b></p>
                </div>
              </>
            );
            return it.post_id
              ? <Link key={i} href={`/detail/${it.post_id}`} className="flex gap-2.5 hover:opacity-80">{inner}</Link>
              : <Link key={i} href={`/furid/${it.actor?.fur_id}`} className="flex gap-2.5 hover:opacity-80">{inner}</Link>;
          })}
        </div>
      ) : <div className="py-4 text-center"><img src="/brand/small/mascot-head.webp" alt="" className="mx-auto mb-1 h-10 w-auto" /><p className="text-xs text-muted-foreground">{q.isError ? '暂时无法加载动态' : '发帖、评论或关注他人后，动态会显示在这里。'}</p></div>}
    </Shell>
  );
}

function RandomWidget({ block, siblings, home }: { block: BlockItem; siblings: BlockItem[]; home: WidgetCtx['home'] }) {
  const limit = block.limit || 5;
  const showSummary = blockOption(block, 'showSummary', true);
  const showMeta = blockOption(block, 'showMeta', true);
  const showShuffle = blockOption(block, 'showShuffle', true);
  const [offset, setOffset] = React.useState(0);
  const rankings = siblings.filter(b => b.type === 'hot-posts');
  const queries = useQueries({
    queries: rankings.length ? rankings.map(b => postListQuery(b, siblings)) : [postListQuery(undefined, siblings)],
  });
  const loading = queries.some(q => q.isLoading);
  const items = queries[0].data?.items;
  const candidates = React.useMemo(() => {
    const unique = new Map<number, Content>();
    for (const item of [...(home?.hot || []), ...(home?.works || []), ...(items || [])]) unique.set(item.id, item);
    const shuffled = [...unique.values()];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }, [home, items]);

  const ranked = new Set(rankings.flatMap((b, i) => queries[i].data?.items.slice(0, b.limit || 5).map(item => item.id) || []));
  const pool = candidates.filter(item => !ranked.has(item.id));
  const rows = Array.from({ length: Math.min(limit, pool.length) }, (_, i) => pool[(offset + i) % pool.length]);
  if (!loading && !rows.length && ranked.size) return null;
  return (
    <Shell title={block.title || '随便看看'} loading={loading} className="sidebar-stories"
      extra={showShuffle && pool.length > limit && (
        <button type="button" onClick={() => setOffset(n => (n + limit) % pool.length)}
          className="-my-2 inline-flex min-h-10 items-center gap-1 text-xs text-muted-foreground hover:text-primary-ink">
          <RefreshCw aria-hidden className="size-3.5" />换一批
        </button>
      )}>
      {loading ? <WidgetRowsSkeleton rows={limit} variant="random" /> : rows.length ? (
        <ul className="space-y-3" aria-live="polite">
          {rows.map(item => {
            const cover = item.cover || item.images?.[0];
            return (
              <li key={item.id}>
                <Link href={contentHref(item)} className="sidebar-story group items-center">
                  <span className="min-w-0 flex-1">
                    {/* 给标题与摘要共用两行，长标题优先，换批时下方榜单不跳动。 */}
                    <span className={cn('block', showSummary && 'h-10 overflow-hidden')}>
                      <span className="sidebar-title">{item.title || item.summary || '无标题'}</span>
                      {showSummary && item.title && item.summary && item.summary !== item.title &&
                        <span className="mt-1 block truncate text-xs leading-4 text-secondary-foreground">{item.summary}</span>}
                    </span>
                    {showMeta && <PostMeta item={item} />}
                  </span>
                  {cover && <MediaImage src={cover} alt="" compact thumbSquare sizes="44px" className="size-11 shrink-0 rounded-lg bg-muted object-cover" />}
                </Link>
              </li>
            );
          })}
        </ul>
      ) : <p className="text-sm text-muted-foreground">{queries[0].isError ? '推荐暂时无法加载' : '暂无推荐内容'}</p>}
    </Shell>
  );
}

interface ActiveUserItem {
  id: number;
  fur_id: number;
  username: string;
  nickname: string;
  avatar: string | null;
  bio?: string | null;
  role?: User['role'];
  certified?: boolean;
  created_at?: string;
  last_active_at: string | null;
}

function ActiveUsersWidget({ block }: { block: BlockItem }) {
  const limit = block.limit || 8;
  const showAvatar = blockOption(block, 'showAvatar', true);
  const showTime = blockOption(block, 'showTime', true);
  const q = useQuery({
    queryKey: ['widget-active-users', limit],
    queryFn: () => api<{ items: ActiveUserItem[] }>(`/users/active?limit=${limit}`),
    staleTime: 30_000,
  });
  const rows = (q.data?.items || []).slice(0, limit);
  return (
    <Shell title={block.title || '活跃用户'} loading={q.isLoading}>
      {q.isLoading ? <WidgetRowsSkeleton rows={limit} variant="avatar" /> : rows.length ? (
        <div className="space-y-2.5">
          {rows.map((u) => (
            <Link key={u.id} href={`/furid/${u.fur_id}`} className="group flex items-center gap-2.5 hover:text-primary">
              {showAvatar ? <UserAvatar user={u} size={30} /> : null}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-medium group-hover:text-primary">{u.nickname || u.username || '社区用户'}</span>
                {showTime ? (
                  <span className="mt-0.5 block truncate text-[10px] leading-4 text-muted-foreground">
                    {u.last_active_at ? `活跃于 ${timeAgo(u.last_active_at)}` : u.created_at ? `加入于 ${formatDate(u.created_at)}` : '社区用户'}
                  </span>
                ) : null}
              </span>
            </Link>
          ))}
        </div>
      ) : q.isError ? (
        <button type="button" className="min-h-11 w-full text-sm text-primary-ink" onClick={() => void q.refetch()}>加载失败，点击重试</button>
      ) : <p className="py-3 text-center text-sm text-muted-foreground">暂无活跃用户</p>}
    </Shell>
  );
}

function AnnouncementWidget() {
  const site = useSite();
  const text = site?.home?.announcement;
  if (!text) return null;
  return <div className="rounded-lg bg-accent p-3 text-xs leading-6 text-accent-foreground">{text}</div>;
}

function StatsWidget({ block }: { block: BlockItem }) {
  const site = useSite();
  const stats = site?.stats;
if (!stats) return <Shell title={block.title || '站点数据'} loading><div className="grid grid-cols-2 gap-2">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-[52px] rounded-md" />)}</div></Shell>;
  const rows = [
    { label: '注册用户', value: stats.users, on: blockOption(block, 'showUsers', true) },
    { label: '论坛帖子', value: stats.posts, on: blockOption(block, 'showPosts', true) },
    { label: '文章', value: stats.articles, on: blockOption(block, 'showArticles', true) },
    { label: '图文', value: stats.works, on: blockOption(block, 'showWorks', true) },
  ].filter((row) => row.on && row.value != null);
  if (!rows.length) return null;
  return (
<Shell title={block.title || '站点数据'}>
      <div className="grid grid-cols-2 gap-2">
        {rows.map((row) => (
          <div key={row.label} className="rounded-md bg-muted px-2.5 py-2">
            <b className="stat-num block text-sm">{formatCount(row.value)}</b>
            <span className="text-xs text-muted-foreground">{row.label}</span>
          </div>
        ))}
      </div>
    </Shell>
  );
}

function LinksWidget({ block }: { block: BlockItem }) {
  const limit = block.limit || 8;
  const showLogo = blockOption(block, 'showLogo', true);
  const newTab = blockOption(block, 'newTab', true);
  const q = useQuery({
    queryKey: ['widget-links', limit],
    queryFn: () => api<{ id: number; name: string; url: string; logo: string | null }[]>('/links'),
    staleTime: 5 * 60_000,
  });
  const rows = (q.data || []).slice(0, limit);
  if (q.isLoading) return <Shell title={block.title || '友情链接'} loading><div className="flex flex-wrap gap-1.5">{[1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} className="h-6 w-16 rounded-sm" />)}</div></Shell>;
  if (!rows.length) return null;
  return (
    <Shell title={block.title || '友情链接'}>
      <div className="flex flex-wrap gap-1.5">
        {rows.map((l) => (
          <a key={l.id} href={l.url} target={newTab ? '_blank' : undefined} rel={newTab ? 'noreferrer noopener' : undefined} className="inline-flex items-center gap-1 rounded-sm border border-border bg-muted px-2 py-1 text-xs text-muted-foreground transition-colors hover:border-primary hover:text-primary">
            {showLogo ? (l.logo ? <MediaImage src={l.logo} alt="" compact sizes="16px" thumbSquare className="size-3.5 rounded-sm object-cover" /> : <Activity className="size-3" />) : null}{l.name}
          </a>
        ))}
      </div>
    </Shell>
  );
}
