'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Activity, ChartNoAxesColumn, Flame, MessageCircle, RefreshCw, Search } from 'lucide-react';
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
  onSearch?: (q: string) => void;
  tag?: string;
  onTag?: (slug: string) => void;
  home?: { hot?: Content[]; announcement?: string } | null;
  onShuffle?: () => void;
  shuffle?: number;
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
  return <>{blocks.map((block) => <Widget key={block.id} block={block} ctx={ctx} />)}</>;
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

function Widget({ block, ctx }: { block: BlockItem; ctx?: WidgetCtx }) {
  switch (block.type) {
    case 'search': return <SearchWidget block={block} ctx={ctx} />;
    case 'hot-articles': return <Deferred><HotArticlesWidget block={block} /></Deferred>;
    case 'hot-posts': return <Deferred><HotPostsWidget block={block} /></Deferred>;
    case 'videos': return <Deferred><VideosWidget block={block} /></Deferred>;
    case 'recent-comments': return <Deferred><RecentCommentsWidget block={block} /></Deferred>;
    case 'tags': return <Deferred><TagsWidget block={block} ctx={ctx} /></Deferred>;
    case 'toc': return <TocWidget block={block} ctx={ctx} />;
    case 'author': return <AuthorWidget block={block} ctx={ctx} />;
    case 'related': return <RelatedWidget block={block} ctx={ctx} />;
    case 'report': return <ReportWidget block={block} ctx={ctx} />;
    case 'live': return <Deferred><LiveWidget block={block} /></Deferred>;
    case 'random': return <Deferred><RandomWidget block={block} ctx={ctx} /></Deferred>;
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
        <div className="mb-2.5 flex items-center gap-1.5 border-b border-border pb-2">
          <Skeleton className="h-[18px] w-16" />
          {extra ? <Skeleton className="ml-auto h-2.5 w-8" /> : null}
        </div>
      ) : title ? (
        <div className="mb-2.5 flex items-center gap-1.5 border-b border-border pb-2">
          <h3 className="text-[15px] font-semibold">{title}</h3>
          {extra ? <div className="ml-auto flex items-center gap-1 text-[11px]">{extra}</div> : null}
        </div>
      ) : null}
      <div className={bodyClassName}>{children}</div>
    </div>
  );
}

function RankMark({ n }: { n: number }) {
  return n <= 3
    ? <img src={`/old/rank-${n}.svg`} alt={`第${n}名`} className="h-5 w-[18px] shrink-0" />
    : <span className="stat-num grid size-5 shrink-0 place-items-center rounded-[5px] bg-muted text-[11px] font-semibold text-muted-foreground">{n}</span>;
}

function contentHref(item: Content) {
  return item.type === 'article' ? `/article/${item.slug || item.id}` : item.type === 'work' ? `/work/${item.id}` : item.type === 'video' ? `/video/${item.id}` : `/detail/${item.id}`;
}

/* ---------------------------------- 搜索 ---------------------------------- */

function SearchWidget({ block, ctx }: { block: BlockItem; ctx?: WidgetCtx }) {
  const router = useRouter();
  const site = useSite();
  const [q, setQ] = React.useState('');
  const placeholder = blockOption(block, 'placeholder', '') || (ctx?.onSearch ? '搜索本页内容' : '搜索文章 / 内容');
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
          e.preventDefault();
          const keyword = q.trim();
          if (!keyword) return;
          if (ctx?.onSearch) ctx.onSearch(keyword);
          else router.push(`/search?q=${encodeURIComponent(keyword)}`);
        }}
        className="flex gap-2"
      >
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} className="h-9 w-full rounded-md border border-border bg-muted/50 pl-8 pr-3 text-xs outline-none focus:border-primary/40 focus:bg-card" />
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

function HotArticlesWidget({ block }: { block: BlockItem }) {
  const limit = block.limit || 6;
  const sort = block.sort || 'hot';
  const showRank = blockOption(block, 'showRank', true);
  const showTime = blockOption(block, 'showTime', true);
  const q = useQuery({
    queryKey: ['widget-hot-articles', sort, limit],
    queryFn: () => api<{ items: Content[] }>(`/contents?type=article&sort=${sort}&page=1&limit=${limit}`),
    staleTime: 60_000,
  });
  const rows = q.data?.items || [];
  return (
    <Shell title={listTitle(block, '文章')} loading={q.isLoading} extra={<span className="flex items-center gap-0.5 text-[11px] font-semibold text-primary"><Flame className="size-3 fill-current" />HOT</span>}>
      {q.isLoading ? <WidgetRowsSkeleton rows={limit} variant="rank" /> : rows.length ? rows.map((item, i) => (
        <Link key={item.id} href={`/article/${item.slug || item.id}`} className="flex items-center gap-2 border-b border-border/60 py-1.5 last:border-0">
          {showRank ? <RankMark n={i + 1} /> : null}
          <span className="min-w-0 flex-1 truncate text-[13px] hover:text-primary">{item.title}</span>
          {showTime ? <span className="shrink-0 text-xs text-muted-foreground/70">{timeAgo(item.published_at || item.created_at)}</span> : null}
        </Link>
      )) : <div className="py-2.5 text-center"><img src="/brand/small/mascot-head.webp" alt="" className="mx-auto mb-1 h-10 w-auto" /><p className="text-xs text-muted-foreground/70">暂无内容</p></div>}
    </Shell>
  );
}

function HotPostsWidget({ block }: { block: BlockItem }) {
  const limit = block.limit || 5;
  const sort = block.sort || 'hot';
  const showRank = blockOption(block, 'showRank', true);
  const showAuthor = blockOption(block, 'showAuthor', true);
  const showComments = blockOption(block, 'showComments', true);
  const showTime = blockOption(block, 'showTime', true);
  const q = useQuery({
    queryKey: ['widget-hot-posts', sort, limit],
    queryFn: () => api<{ items: Content[] }>(`/contents?type=post&sort=${sort}&page=1&limit=${limit}`),
    staleTime: 60_000,
  });
  const rows = q.data?.items || [];
  return (
    <Shell title={listTitle(block, '帖子')} loading={q.isLoading} extra={<span className="flex items-center gap-0.5 text-[11px] font-semibold text-primary"><Flame className="size-3 fill-current" />HOT</span>}>
      {q.isLoading ? <WidgetRowsSkeleton rows={limit} variant="post" /> : rows.length ? (
        <ol className="space-y-2.5">
          {rows.map((item, i) => (
            <li key={item.id} className="flex items-start gap-2.5 text-xs">
              {showRank ? <RankMark n={i + 1} /> : null}
              <div className="min-w-0 flex-1">
                <Link href={`/detail/${item.id}`} className="line-clamp-1 hover:text-primary">{item.title || '无标题'}</Link>
                {showAuthor || showComments ? (
                  <p className="mt-0.5 flex items-center gap-2 text-[10px] text-muted-foreground">
                    {showAuthor ? <span className="truncate">{item.author?.nickname || '匿名'}</span> : null}
                    {showComments ? <span className="inline-flex shrink-0 items-center gap-0.5"><MessageCircle className="size-2.5" />{formatCount(item.comment_count || 0)}</span> : null}
                  </p>
                ) : null}
              </div>
              {showTime ? <span className="shrink-0 text-[10px] text-muted-foreground/70">{timeAgo(item.published_at || item.created_at)}</span> : null}
            </li>
          ))}
        </ol>
      ) : <div className="py-2.5 text-center"><img src="/brand/small/mascot-head.webp" alt="" className="mx-auto mb-1 h-10 w-auto" /><p className="text-xs text-muted-foreground/70">暂无内容</p></div>}
    </Shell>
  );
}

function VideosWidget({ block }: { block: BlockItem }) {
  const limit = block.limit || 6;
  const sort = block.sort || 'hot';
  const showRank = blockOption(block, 'showRank', true);
  const showViews = blockOption(block, 'showViews', true);
  const q = useQuery({
    queryKey: ['widget-videos', sort, limit],
    queryFn: () => api<{ items: Content[] }>(`/contents?type=video&sort=${sort}&page=1&limit=${limit}`),
    staleTime: 60_000,
  });
  const rows = q.data?.items || [];
  return (
    <Shell title={listTitle(block, '视频')} loading={q.isLoading} extra={<span className="flex items-center gap-0.5 text-[11px] font-semibold text-primary"><Flame className="size-3 fill-current" />HOT</span>}>
      {q.isLoading ? <WidgetRowsSkeleton rows={limit} variant="rank" /> : rows.length ? rows.map((item, i) => (
        <Link key={item.id} href={`/video/${item.id}`} className="flex items-center gap-2 border-b border-border/60 py-1.5 last:border-0">
          {showRank ? <RankMark n={i + 1} /> : null}
          <span className="min-w-0 flex-1 truncate text-[13px] hover:text-primary">{item.title || '未命名视频'}</span>
          {showViews ? <span className="stat-num shrink-0 text-xs text-muted-foreground/70">{formatCount(item.view_count)} 播放</span> : null}
        </Link>
      )) : <div className="py-2.5 text-center"><img src="/brand/clapper.png" alt="" className="mx-auto mb-1 h-10 w-auto" /><p className="text-xs text-muted-foreground/70">暂无视频</p></div>}
    </Shell>
  );
}

function RecentCommentsWidget({ block }: { block: BlockItem }) {
  const limit = block.limit || 6;
  const showAvatar = blockOption(block, 'showAvatar', true);
  const showName = blockOption(block, 'showName', true);
  const showTime = blockOption(block, 'showTime', true);
  const showContent = blockOption(block, 'showContent', true);
  const showSource = blockOption(block, 'showSource', true);
  const q = useQuery({
    queryKey: ['widget-recent-comments', limit],
    queryFn: () => api<{ id: number; content: string; created_at: string; content_id: number; content_title: string; content_type: string; content_slug: string | null; author: User }[]>(`/comments/recent?limit=${limit}`),
    staleTime: 30_000,
  });
  const rows = q.data || [];
  if (q.isLoading) return <Shell title={block.title || '最近评论'} loading extra={<MessageCircle className="size-3.5 text-muted-foreground" />}><WidgetRowsSkeleton rows={limit} variant="comment" /></Shell>;
  if (!rows.length) return null;
  const href = (c: { content_type: string; content_id: number; content_slug: string | null }) =>
    c.content_type === 'article' ? `/article/${c.content_slug || c.content_id}` : c.content_type === 'work' ? `/work/${c.content_id}` : c.content_type === 'video' ? `/video/${c.content_id}` : `/detail/${c.content_id}`;
  /* 参考样式：头像+昵称+右对齐日期 一行，下方整宽软蓝圆角气泡，
     气泡顶部左上倒三角尾巴尖端向上对正头像；表情按行内小图真实渲染。
     头像 / 用户名 / 时间 / 内容 / 来源均可在后台「设置」弹窗里单独开关 */
  const md = (s: string) => { const d = new Date(s); return `${d.getMonth() + 1}月${d.getDate()}日`; };
  return (
    <Shell title={block.title || '最近评论'} extra={<MessageCircle className="size-3.5 text-muted-foreground" />}>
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
  const recent = showRecent ? ((profile?.articles?.length ? profile.articles : profile?.contents) || []).slice(0, recentCount) : [];
  return (
    <Shell className="p-4">
      <div className="flex items-center gap-3">
        <UserAvatar user={author} size={48} link badges />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <Link href={`/furid/${author.fur_id}`} className="truncate text-sm font-semibold hover:text-primary">{author.nickname}</Link>
          </div>
          {showBio ? <p className="mt-0.5 line-clamp-2 text-[11px] leading-4 text-muted-foreground">{author.bio || '这个人很神秘，什么都没有写'}</p> : null}
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px] leading-4">
        <span className="rounded-sm bg-muted px-1.5 py-0.5 text-muted-foreground">加入于 {formatDate(profile?.user?.created_at || author.created_at)}</span>
        <span className="rounded-sm bg-muted px-1.5 py-0.5 text-muted-foreground">创作 {formatCount(author.stats?.posts || 0)} 篇</span>
      </div>
      {showStats ? (
        <div className="mt-3 grid grid-cols-3 border-t border-border pt-3 text-xs">
          <div><b className="stat-num block">{formatCount(author.stats?.posts || 0)}</b><span className="text-[10px] text-muted-foreground">发布</span></div>
          <div><b className="stat-num block">{formatCount(author.stats?.followers || 0)}</b><span className="text-[10px] text-muted-foreground">粉丝</span></div>
          <div><b className="stat-num block">{formatCount(author.stats?.following || 0)}</b><span className="text-[10px] text-muted-foreground">关注</span></div>
        </div>
      ) : null}
      {recent.length ? (
        <div className="mt-3 border-t border-border pt-3">
          <h4 className="mb-2 text-[11px] font-semibold text-muted-foreground">最近发布</h4>
          <div className="space-y-2">
            {recent.map((w) => (
              <Link key={w.id} href={contentHref(w)} className="group flex items-center gap-2">
                {w.cover || w.images?.[0] ? (
                  <span className="h-9 w-12 shrink-0 overflow-hidden rounded-sm bg-muted">
                    <MediaImage src={w.cover || w.images[0]} alt="" loading="lazy" compact sizes="48px" className="size-full object-cover" />
                  </span>
                ) : null}
                <span className="min-w-0 flex-1 truncate text-xs group-hover:text-primary">{w.title}</span>
                <span className="stat-num shrink-0 text-[10px] text-muted-foreground/70">{formatCount(w.view_count)}</span>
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
          <Link key={item.id} href={contentHref(item)} className="block">
            <p className="line-clamp-2 text-xs leading-5 hover:text-primary">{item.title}</p>
            {showAuthor || showViews ? (
              <p className="mt-1 text-[10px] text-muted-foreground">
                {showAuthor ? item.author?.nickname : null}
                {showAuthor && showViews ? ' · ' : null}
                {showViews ? `${formatCount(item.view_count)} 浏览` : null}
              </p>
            ) : null}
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
    <div className="card-surface p-4 text-[11px] leading-6 text-muted-foreground">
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
    <Shell title={block.title || '实时动态'} loading={q.isLoading} extra={<span className="flex items-center gap-1 text-[9px] font-semibold text-primary">LIVE<i className="size-1.5 animate-pulse rounded-full bg-primary" /></span>}>
      {q.isLoading ? <WidgetRowsSkeleton rows={limit} variant="avatar" /> : items.length ? (
        <div className="space-y-3">
          {items.map((it, i) => {
            const inner = (
              <>
                {showAvatar ? <UserAvatar user={it.actor} size={36} /> : null}
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-xs"><span className="truncate font-medium">{it.actor?.nickname || '神秘用户'}</span>{showTime ? <span className="ml-auto shrink-0 text-[10px] text-muted-foreground">{timeAgo(it.at)}</span> : null}</p>
                  <p className="mt-0.5 truncate text-[10px] text-muted-foreground">{FEED_VERB[it.type] || '互动了'} <b className="font-medium text-foreground/80">{it.type === 'post' ? '一条新帖子' : `${it.target_name || '的内容'}${it.type === 'follow' ? '' : ' 的内容'}`}</b></p>
                </div>
              </>
            );
            return it.post_id
              ? <Link key={i} href={`/detail/${it.post_id}`} className="flex gap-2.5 hover:opacity-80">{inner}</Link>
              : <Link key={i} href={`/furid/${it.actor?.fur_id}`} className="flex gap-2.5 hover:opacity-80">{inner}</Link>;
          })}
        </div>
      ) : <div className="py-4 text-center"><img src="/brand/small/mascot-head.webp" alt="" className="mx-auto mb-1 h-10 w-auto" /><p className="text-[11px] text-muted-foreground">暂无动态</p></div>}
    </Shell>
  );
}

function RandomWidget({ block, ctx }: { block: BlockItem; ctx?: WidgetCtx }) {
  const limit = block.limit || 5;
  const showSummary = blockOption(block, 'showSummary', true);
  const showMeta = blockOption(block, 'showMeta', true);
  const showShuffle = blockOption(block, 'showShuffle', true);
  const [shift, setShift] = React.useState(ctx?.shuffle || 0);
  const fallback = useQuery({
    queryKey: ['widget-random-fallback', limit],
    queryFn: () => api<{ items: Content[] }>(`/contents?sort=hot&page=1&limit=20`),
    enabled: !(ctx?.home?.hot?.length),
    staleTime: 60_000,
  });
  const pool = ctx?.home?.hot?.length ? ctx.home.hot : fallback.data?.items || [];
  const rows = pool.length ? Array.from({ length: Math.min(limit, pool.length) }, (_, i) => pool[(shift + i) % pool.length]) : [];
  const shuffle = () => { if (ctx?.onShuffle) ctx.onShuffle(); else setShift((s) => s + 1); };
  return (
    <Shell
      title={block.title || '随便看看'}
      loading={fallback.isLoading && !pool.length}
      extra={showShuffle ? <button onClick={shuffle} className="inline-flex items-center gap-1 text-[10px] font-normal text-muted-foreground transition-colors hover:text-primary"><RefreshCw className="size-3" />换一批</button> : undefined}
    >
      {fallback.isLoading && !pool.length ? <WidgetRowsSkeleton rows={limit} variant="post" /> : rows.length ? (
        <div className="space-y-3">
          {rows.map((item, i) => (
            <Link key={`${item.id}-${i}`} href={contentHref(item)} className="flex gap-2.5">
              <RankMark n={i + 1} />
              <div className="min-w-0">
                <p className="line-clamp-1 text-xs font-medium hover:text-primary">{item.title}</p>
                {showSummary && item.summary ? <p className="mt-0.5 line-clamp-1 text-[10px] text-muted-foreground">{item.summary}</p> : null}
                {showMeta ? <p className="mt-0.5 flex items-center gap-1 text-[10px] text-muted-foreground"><MessageCircle className="size-3" />{formatCount(item.comment_count || 0)} 评论 · {item.author?.nickname}</p> : null}
              </div>
            </Link>
          ))}
        </div>
      ) : <div className="py-4 text-center"><img src="/brand/small/mascot-head.webp" alt="" className="mx-auto mb-1 h-10 w-auto" /><p className="text-[11px] text-muted-foreground">暂无内容</p></div>}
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
  if (!stats) return <Shell title={block.title || '站点数据'} loading extra={<ChartNoAxesColumn className="size-3.5 text-muted-foreground" />}><div className="grid grid-cols-2 gap-2">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-[52px] rounded-md" />)}</div></Shell>;
  const rows = [
    { label: '注册用户', value: stats.users, on: blockOption(block, 'showUsers', true) },
    { label: '论坛帖子', value: stats.posts, on: blockOption(block, 'showPosts', true) },
    { label: '文章', value: stats.articles, on: blockOption(block, 'showArticles', true) },
    { label: '图文', value: stats.works, on: blockOption(block, 'showWorks', true) },
  ].filter((row) => row.on);
  if (!rows.length) return null;
  return (
    <Shell title={block.title || '站点数据'} extra={<ChartNoAxesColumn className="size-3.5 text-muted-foreground" />}>
      <div className="grid grid-cols-2 gap-2">
        {rows.map((row) => (
          <div key={row.label} className="rounded-md bg-muted px-2.5 py-2">
            <b className="stat-num block text-sm">{formatCount(row.value || 0)}</b>
            <span className="text-[10px] text-muted-foreground">{row.label}</span>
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
          <a key={l.id} href={l.url} target={newTab ? '_blank' : undefined} rel={newTab ? 'noreferrer noopener' : undefined} className="inline-flex items-center gap-1 rounded-sm border border-border bg-muted px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:border-primary hover:text-primary">
            {showLogo ? (l.logo ? <MediaImage src={l.logo} alt="" compact sizes="16px" thumbSquare className="size-3.5 rounded-sm object-cover" /> : <Activity className="size-3" />) : null}{l.name}
          </a>
        ))}
      </div>
    </Shell>
  );
}
