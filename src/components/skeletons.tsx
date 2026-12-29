import * as React from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { defaultLayout, type BlockItem } from '@/lib/blocks';

/* 通用骨架屏：尺寸与真实内容对齐，避免数据加载完成前后的高度塌陷 */

export function PostCardSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn('card-surface p-4', className)}>
      <div className="flex items-center gap-2.5">
        <Skeleton className="size-[34px] shrink-0 rounded-full" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-2.5 w-16" />
        </div>
        <Skeleton className="size-4" />
      </div>
      <div className="mt-3 space-y-2">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-4/5" />
      </div>
      <Skeleton className="mt-3 h-32 w-full rounded-md" />
      <div className="mt-3 flex items-center gap-5 border-t border-border pt-2.5">
        <Skeleton className="h-3.5 w-10" />
        <Skeleton className="h-3.5 w-10" />
        <Skeleton className="h-3.5 w-10" />
        <Skeleton className="ml-auto h-3.5 w-10" />
      </div>
    </div>
  );
}

export function PostListSkeleton({ count = 3, className }: { count?: number; className?: string }) {
  return <div className={cn('space-y-3', className)}>{Array.from({ length: count }, (_, i) => <PostCardSkeleton key={i} />)}</div>;
}

/** 文章列表行骨架：左图右文，行高与真实文章行一致（桌面 173px / 移动 117px） */
export function ArticleRowSkeleton() {
  return (
    <div className="flex gap-4 border-b border-border px-5 py-4 last:border-0 max-md:gap-3 max-md:px-3.5 max-md:py-3">
      <Skeleton className="h-[140px] w-[200px] shrink-0 rounded-md max-md:h-[84px] max-md:w-[112px] max-md:rounded-lg" />
      <div className="flex min-w-0 flex-1 flex-col">
        {/* 标题：桌面单行 24px，移动固定两行 42px，与真实标题区同高 */}
        <div className="flex h-6 items-center max-md:h-[42px] max-md:flex-col max-md:items-start max-md:justify-center max-md:gap-[7px]">
          <Skeleton className="h-4 w-2/3 max-md:w-11/12" />
          <Skeleton className="hidden h-4 w-3/5 max-md:block" />
        </div>
        <div className="mb-2.5 mt-2 space-y-[7px] max-md:hidden">
          <Skeleton className="h-[13px] w-full" />
          <Skeleton className="h-[13px] w-4/5" />
        </div>
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-2">
          <span className="flex items-center gap-1.5 max-md:h-5 max-md:basis-full">
            <Skeleton className="size-[22px] shrink-0 rounded-full max-md:size-[18px]" />
            <Skeleton className="h-3 w-16" />
          </span>
          <Skeleton className="h-3 w-20 max-md:hidden" />
          <Skeleton className="ml-auto h-3 w-24 max-md:hidden" />
          <Skeleton className="hidden h-4 w-32 max-md:block" />
        </div>
      </div>
    </div>
  );
}

/** 三宫格轮播骨架：与 BannerGrid 同尺寸，加载时占住位置 */
export function BannerGridSkeleton() {
  return (
    <section className="banner-grid grid grid-cols-1 gap-3 min-[861px]:grid-cols-[1fr_280px] min-[861px]:gap-4 min-[993px]:grid-cols-[1fr_320px]">
      <Skeleton className="h-[152px] rounded-lg min-[769px]:h-[320px]" />
      <div className="flex flex-row gap-3 min-[861px]:flex-col min-[861px]:gap-4">
        <Skeleton className="h-[152px] flex-1 rounded-lg" />
        <Skeleton className="h-[152px] flex-1 rounded-lg" />
      </div>
    </section>
  );
}

/** 图文瀑布流骨架：宽高比占位 + 双行标题 + 作者行，列数与真实网格一致（narrow=带侧栏） */
const MASONRY_RATIOS = ['aspect-[3/4]', 'aspect-[4/5]', 'aspect-square', 'aspect-[3/4]', 'aspect-[4/3]', 'aspect-[4/5]', 'aspect-[3/4]', 'aspect-[5/6]', 'aspect-square', 'aspect-[4/5]'];

export function WorkMasonrySkeleton({ count = 12, narrow = false }: { count?: number; narrow?: boolean }) {
  return (
    <div className={cn('columns-2 gap-2.5 min-[769px]:columns-3 min-[769px]:gap-3.5', narrow ? 'min-[1101px]:columns-3' : 'min-[1101px]:columns-4')}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="mb-4 break-inside-avoid min-[769px]:mb-6">
          <Skeleton className={cn('w-full rounded-lg', MASONRY_RATIOS[i % MASONRY_RATIOS.length])} />
          <div className="mt-2.5 space-y-1.5 px-0.5">
            <Skeleton className="h-4 w-11/12" />
            <Skeleton className="h-4 w-3/5" />
          </div>
          <div className="mt-2 flex items-center gap-1.5 px-0.5">
            <Skeleton className="size-5 shrink-0 rounded-full" />
            <Skeleton className="h-3 w-16" />
            <Skeleton className="ml-auto h-3 w-8" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** 视频卡片网格骨架 */
export function VideoGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-lg border border-border bg-card">
          <Skeleton className="aspect-video w-full rounded-none" />
          <div className="space-y-2 p-2.5">
            <Skeleton className="h-3.5 w-4/5" />
            <div className="flex items-center gap-1.5"><Skeleton className="size-4 rounded-full" /><Skeleton className="h-2.5 w-20" /></div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** 侧栏小工具内部的行骨架 */
/** 侧栏组件行骨架：形状与各 widget 真实行一一对应
 *  rank=榜单标记+单行标题+右侧时间（热门文章/视频）；post=排名和帖子，random=推荐和缩略图；
 *  comment=圆头像+昵称时间行+两行正文+来源（最近评论）；avatar=圆头像+两行（实时动态） */
export function WidgetRowsSkeleton({ rows = 4, variant = 'plain', avatar = false }: { rows?: number; variant?: 'plain' | 'rank' | 'post' | 'random' | 'comment' | 'avatar'; avatar?: boolean }) {
  const v = avatar ? 'avatar' : variant;
  return (
    <div className={v === 'post' || v === 'random' ? 'space-y-3' : v === 'avatar' ? 'space-y-3' : ''}>
      {Array.from({ length: rows }, (_, i) =>
        v === 'rank' ? (
          <div key={i} className="flex items-center gap-2 border-b border-border/60 py-1.5 last:border-0">
            <Skeleton className="size-5 shrink-0 rounded-[5px]" />
            <Skeleton className="h-3.5 min-w-0 flex-1" style={{ maxWidth: `${78 - (i % 3) * 14}%` }} />
            <Skeleton className="h-3 w-9 shrink-0" />
          </div>
        ) : v === 'post' || v === 'random' ? (
          <div key={i} className="flex min-h-11 gap-2">
            {v === 'post' && <Skeleton className="mt-1 size-4 shrink-0" />}
            <div className="min-w-0 flex-1">
              <Skeleton className="h-4 w-full" />
              {v === 'random' && <Skeleton className="mt-2 h-3 w-4/5" />}
              <Skeleton className="mt-2 h-3 w-1/2" />
            </div>
            {v === 'random' && <Skeleton className="size-11 shrink-0 rounded-lg" />}
          </div>
        ) : v === 'comment' ? (
          <div key={i} className="flex gap-2.5 border-b border-border/60 py-2.5 last:border-0">
            <Skeleton className="size-[30px] shrink-0 rounded-full" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5"><Skeleton className="h-3 w-16" /><Skeleton className="h-2.5 w-9" /></div>
              <Skeleton className="mt-1 h-3 w-full" />
              <Skeleton className="mt-1 h-3 w-4/5" />
              <Skeleton className="mt-1 h-2.5 w-1/2" />
            </div>
          </div>
        ) : v === 'avatar' ? (
          <div key={i} className="flex items-center gap-2.5">
            <Skeleton className="size-9 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2"><Skeleton className="h-3 w-20" /><Skeleton className="ml-auto h-2.5 w-8" /></div>
              <Skeleton className="mt-1 h-2.5 w-3/4" />
            </div>
          </div>
        ) : (
          <div key={i} className="flex items-center gap-2 py-1.5">
            <Skeleton className="size-5 shrink-0" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton className="h-3 w-3/4" />
              <Skeleton className="h-2.5 w-1/3" />
            </div>
          </div>
        ),
      )}
    </div>
  );
}

/** 单个侧栏工具卡骨架：卡片 p-3.5 + 标题行（mb-2.5 border-b pb-2）+ 按 widget 类型的行骨架 */
export function SideWidgetSkeleton({ rows = 4, variant = 'plain', avatar = false }: { rows?: number; variant?: 'plain' | 'rank' | 'post' | 'random' | 'comment' | 'avatar'; avatar?: boolean }) {
  return (
    <div className={cn('card-surface p-3.5', (variant === 'post' || variant === 'random') && 'sidebar-stories')}>
      <div className="mb-2.5 flex items-center gap-1.5 border-b border-border pb-2">
        <Skeleton className="h-[18px] w-16" />
        <Skeleton className="ml-auto h-2.5 w-8" />
      </div>
      <WidgetRowsSkeleton rows={rows} variant={variant} avatar={avatar} />
    </div>
  );
}

export function SidebarSkeleton({ count = 3 }: { count?: number }) {
  return <div className="space-y-3">{Array.from({ length: count }, (_, i) => <SideWidgetSkeleton key={i} rows={i === 1 ? 3 : 4} variant={i === 1 ? 'comment' : 'rank'} />)}</div>;
}

/** 列表页整体骨架：首页 / 频道页 / 分类页等（同时作为站点全局 loading） */
export function ListPageSkeleton() {
  return (
    <div className="page-wrap py-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          <BannerGridSkeleton />
          <div className="card-surface mt-3 flex items-center gap-5 px-3 py-3.5">
            <Skeleton className="h-4 w-12" />
            <Skeleton className="h-4 w-12" />
            <Skeleton className="h-4 w-12" />
          </div>
          <div className="card-surface mt-3 flex items-center gap-2 p-3">
            <Skeleton className="size-[30px] shrink-0 rounded-full" />
            <Skeleton className="h-8 flex-1" />
            <Skeleton className="h-8 w-16 shrink-0" />
          </div>
          <div className="mt-3 space-y-3"><PostCardSkeleton /><PostCardSkeleton /><PostCardSkeleton /></div>
        </div>
        <aside className="hidden space-y-3 lg:block"><SidebarSkeleton /></aside>
      </div>
    </div>
  );
}

/** 单个积木的纯骨架卡：形状与对应 widget 真实外壳一致，加载期不出现文字 / 图标 */
export function BlockSkeleton({ block }: { block: BlockItem }) {
  const rows = block.limit || 6;
  const head = (extra = false) => (
    <div className="mb-2.5 flex items-center gap-1.5 border-b border-border pb-2">
      <Skeleton className="h-[18px] w-16" />
      {extra ? <Skeleton className="ml-auto h-2.5 w-8" /> : null}
    </div>
  );
  switch (block.type) {
    case 'search':
      return (
        <div className="card-surface p-3.5">
          <div className="flex gap-2">
            <Skeleton className="h-9 min-w-0 flex-1" />
            <Skeleton className="h-9 w-[60px] shrink-0" />
          </div>
        </div>
      );
    case 'tags':
      return (
        <div className="card-surface p-3.5">
          {head()}
          <div className="flex flex-wrap gap-1.5">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-6 w-14 rounded-sm" />)}</div>
        </div>
      );
    case 'links':
      return (
        <div className="card-surface p-3.5">
          {head()}
          <div className="flex flex-wrap gap-1.5">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-6 w-16 rounded-sm" />)}</div>
        </div>
      );
    case 'stats':
      return (
        <div className="card-surface p-3.5">
          {head(true)}
          <div className="grid grid-cols-2 gap-2">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[52px] rounded-md" />)}</div>
        </div>
      );
    case 'announcement':
      return (
        <div className="card-surface space-y-1.5 p-3">
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      );
    case 'author':
      return (
        <div className="card-surface p-4">
          <div className="flex items-center gap-3">
            <Skeleton className="size-12 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-2.5 w-full" />
            </div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-border pt-3">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-8" />)}</div>
        </div>
      );
    case 'report':
      return (
        <div className="card-surface p-4">
          <Skeleton className="h-3 w-full" />
          <Skeleton className="mt-1.5 h-3 w-1/2" />
        </div>
      );
    case 'recent-comments':
      return <SideWidgetSkeleton rows={rows} variant="comment" />;
    case 'hot-posts':
    case 'random':
      return <SideWidgetSkeleton rows={rows} variant={block.type === 'random' ? 'random' : 'post'} />;
    case 'live':
      return <SideWidgetSkeleton rows={rows} variant="avatar" />;
    case 'toc':
    case 'related':
      return <SideWidgetSkeleton rows={rows} variant="plain" />;
    default:
      return <SideWidgetSkeleton rows={rows} variant="rank" />;
  }
}

/** 一组积木骨架（侧栏 / 主栏内联），顺序与后台配置一致 */
export function BlocksSkeleton({ blocks, className }: { blocks: BlockItem[]; className?: string }) {
  if (!blocks.length) return null;
  return <div className={cn('space-y-3', className)}>{blocks.map((b) => <BlockSkeleton key={b.id} block={b} />)}</div>;
}

/** 博客文章页整页骨架：与 ArticlesPage 布局一致（轮播 + 筛选 tab + 文章行 + 侧栏），刷新时不跳变 */
export function ArticlesPageSkeleton({ sideBlocks, mainBlocks }: { sideBlocks?: BlockItem[]; mainBlocks?: BlockItem[] } = {}) {
  const def = defaultLayout('articles');
  const side = sideBlocks ?? def.side;
  const main = mainBlocks ?? def.main;
  return (
    <div className="page-wrap py-4">
      <div className="card-surface mb-4 p-3 min-[961px]:hidden">
        <div className="flex gap-2">
          <Skeleton className="h-9 min-w-0 flex-1" />
          <Skeleton className="h-9 w-[60px] shrink-0" />
        </div>
      </div>
      <div className={cn('grid gap-4', side.length && 'min-[961px]:grid-cols-[minmax(0,1fr)_300px]')}>
        <div className="min-w-0">
          <div className="mb-4"><BannerGridSkeleton /></div>
          {main.length ? <div className="mb-4 space-y-3">{main.map((b) => <BlockSkeleton key={b.id} block={b} />)}</div> : null}
          <div className="card-surface overflow-hidden">
            <div className="flex items-center gap-1.5 border-b border-border px-5 py-3.5 max-md:px-3.5 max-md:py-2.5">
              <Skeleton className="h-[33px] w-[60px] rounded-full" />
              <Skeleton className="h-[33px] w-[60px] rounded-full" />
              <Skeleton className="h-[33px] w-[74px] rounded-full" />
            </div>
            {Array.from({ length: 10 }, (_, i) => <ArticleRowSkeleton key={i} />)}
          </div>
        </div>
        {side.length ? (
          <aside className="sticky-side hidden flex-col gap-4 self-start min-[961px]:sticky min-[961px]:flex">
            {side.map((b) => <BlockSkeleton key={b.id} block={b} />)}
          </aside>
        ) : null}
      </div>
    </div>
  );
}

/** 内容详情骨架：作者行 + 标题 + 正文 + 配图 + 侧栏 */
export function DetailPageSkeleton() {
  return (
    <div className="page-wrap py-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          <div className="card-surface p-4 sm:p-5">
            <div className="flex items-center gap-2.5">
              <Skeleton className="size-9 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-3 w-28" />
                <Skeleton className="h-2.5 w-40" />
              </div>
              <Skeleton className="h-7 w-16 shrink-0" />
            </div>
            <Skeleton className="mt-4 h-6 w-4/5" />
            <div className="mt-3 space-y-2">
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-3.5 w-11/12" />
              <Skeleton className="h-3.5 w-3/4" />
            </div>
            <Skeleton className="mt-4 h-[260px] w-full rounded-md" />
            <div className="mt-4 space-y-2">
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-3.5 w-5/6" />
              <Skeleton className="h-3.5 w-2/3" />
            </div>
            <div className="mt-5 flex items-center gap-5 border-t border-border pt-3">
              <Skeleton className="h-4 w-12" />
              <Skeleton className="h-4 w-12" />
              <Skeleton className="h-4 w-12" />
              <Skeleton className="ml-auto h-4 w-12" />
            </div>
          </div>
        </div>
        <aside className="hidden space-y-3 lg:block"><SidebarSkeleton /></aside>
      </div>
    </div>
  );
}

/** 个人主页骨架：封面 + 头像/操作 + 左简介右数据 + 页签 + 双列卡片，与真实布局一致 */
export function ProfilePageSkeleton() {
  return (
    <div className="page-wrap py-4">
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        <Skeleton className="h-36 w-full rounded-none md:h-44" />
        <div className="px-5 pb-5">
          <div className="-mt-10 flex items-end justify-between md:-mt-12">
            <Skeleton className="size-20 shrink-0 rounded-full border-4 border-card md:size-24" />
            <div className="flex gap-2 pb-1"><Skeleton className="h-8 w-20" /><Skeleton className="h-8 w-20" /></div>
          </div>
          <div className="mt-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
            <div className="min-w-0 space-y-2">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-3 w-56 max-w-full" />
              <Skeleton className="h-3 w-64 max-w-full" />
            </div>
            <div className="flex shrink-0 gap-6 pb-1 md:gap-8">
              {[1, 2, 3, 4].map((i) => <div key={i} className="flex flex-col items-center gap-1.5"><Skeleton className="h-6 w-8" /><Skeleton className="h-2.5 w-8" /></div>)}
            </div>
          </div>
        </div>
      </div>
      <div className="card-surface mt-3 flex items-center gap-5 px-4 py-3">
        {[1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} className="h-4 w-12" />)}
      </div>
      <div className="mt-3 grid items-start gap-3 xl:grid-cols-2"><PostCardSkeleton /><PostCardSkeleton /></div>
    </div>
  );
}

/** 创作者中心内容行骨架：缩略图 + 标题/元信息 + 数据列 + 操作，与真实行高一致 */
export function CreatorListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="divide-y divide-border">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-2.5">
          <Skeleton className="h-11 w-16 shrink-0 rounded-md" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="h-2.5 w-1/3" />
          </div>
          <div className="hidden shrink-0 items-center gap-4 md:flex">
            {[1, 2, 3, 4].map((j) => <div key={j} className="flex w-10 flex-col items-center gap-1"><Skeleton className="h-3.5 w-6" /><Skeleton className="h-2.5 w-5" /></div>)}
          </div>
          <div className="flex shrink-0 gap-1.5"><Skeleton className="h-7 w-14" /><Skeleton className="h-7 w-14" /></div>
        </div>
      ))}
    </div>
  );
}

/** 创作者中心整页骨架 */
export function CreatorPageSkeleton() {
  return (
    <div className="page-wrap space-y-3 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2"><Skeleton className="h-6 w-32" /><Skeleton className="h-3 w-48" /></div>
        <Skeleton className="h-8 w-24" />
      </div>
      <div className="card-surface grid grid-cols-5 divide-x divide-border">
        {[1, 2, 3, 4, 5].map((i) => <div key={i} className="space-y-2 px-4 py-3"><Skeleton className="h-3 w-12" /><Skeleton className="h-6 w-8" /></div>)}
      </div>
      <div className="card-surface grid grid-cols-2 divide-x divide-y divide-border min-[769px]:grid-cols-4 min-[769px]:divide-y-0">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center gap-2.5 p-3.5">
            <Skeleton className="size-8 shrink-0 rounded-md" />
            <div className="min-w-0 flex-1 space-y-1.5"><Skeleton className="h-3.5 w-14" /><Skeleton className="h-2.5 w-20" /></div>
          </div>
        ))}
      </div>
      <div className="card-surface overflow-hidden">
        <div className="flex items-center gap-5 border-b border-border px-4 py-3">
          {[1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-4 w-12" />)}
        </div>
        <CreatorListSkeleton />
      </div>
    </div>
  );
}

/** 匿名留言墙便利贴骨架：与真实便利贴同 padding/行数/角落吉祥物占位；纸感配色不随暗色模式变黑 */
export function BottleWallSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="columns-2 gap-5 md:columns-3 lg:columns-4 [--card:#ffffff] [--muted:#ece4d4]">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="relative mb-3 break-inside-avoid rounded-xl bg-card p-4 pb-9 md:mb-4">
          <Skeleton className="h-2.5 w-16" />
          <div className="mt-2.5 space-y-2">
            {Array.from({ length: 3 + (i % 3) }, (_, j) => <Skeleton key={j} className={cn('h-3', j === 2 + (i % 3) ? 'w-2/3' : 'w-full')} />)}
          </div>
          <Skeleton className="absolute bottom-2.5 right-2.5 size-10 rounded-sm" />
        </div>
      ))}
    </div>
  );
}

/** 图文直达页骨架：桌面左图右文面板 / 移动详情骨架 */
export function WorkNoteSkeleton() {
  return (
    <>
      <div className="page-wrap hidden py-4 md:block">
        <div className="mb-3 flex items-center gap-2">
          <Skeleton className="h-8 w-20" />
          <Skeleton className="ml-auto size-8" />
          <Skeleton className="size-8" />
        </div>
        <div className="grid h-[min(720px,calc(100dvh-120px))] min-h-[480px] grid-cols-2 overflow-hidden rounded-lg border border-border bg-card">
          <Skeleton className="rounded-none" />
          <div className="flex min-h-0 flex-col p-5">
            <div className="flex items-center gap-2.5">
              <Skeleton className="size-9 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-1.5"><Skeleton className="h-3.5 w-24" /><Skeleton className="h-2.5 w-16" /></div>
              <Skeleton className="h-7 w-16" />
            </div>
            <Skeleton className="mt-4 h-5 w-4/5" />
            <div className="mt-3 space-y-2"><Skeleton className="h-3.5 w-full" /><Skeleton className="h-3.5 w-full" /><Skeleton className="h-3.5 w-2/3" /></div>
            <div className="mt-auto flex items-center gap-5 border-t border-border pt-3">
              <Skeleton className="h-4 w-12" /><Skeleton className="h-4 w-12" /><Skeleton className="h-4 w-12" /><Skeleton className="ml-auto h-4 w-12" />
            </div>
          </div>
        </div>
      </div>
      <div className="md:hidden"><DetailPageSkeleton /></div>
    </>
  );
}

/** 友情链接卡片骨架：logo + 名称 + 描述，与真实卡片同构 */
export function LinksGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card-surface flex gap-3 p-4">
          <Skeleton className="size-10 shrink-0 rounded-md" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/2" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** 我的页面骨架 */
export function MinePageSkeleton() {
  return (
    <div className="page-wrap max-w-3xl py-4">
      <div className="card-surface p-4">
        <div className="flex items-center gap-3">
          <Skeleton className="size-[58px] shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-48 max-w-full" />
          </div>
          <Skeleton className="size-4 shrink-0" />
        </div>
        <div className="mt-4 grid grid-cols-4 gap-4 border-t border-border pt-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="flex flex-col items-center gap-1.5"><Skeleton className="h-5 w-10" /><Skeleton className="h-2.5 w-8" /></div>
          ))}
        </div>
      </div>
      <div className="card-surface mt-3 p-4">
        <Skeleton className="h-3.5 w-16" />
        <div className="mt-4 grid grid-cols-5 gap-4 sm:grid-cols-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="flex flex-col items-center gap-1.5"><Skeleton className="size-5" /><Skeleton className="h-2.5 w-8" /></div>
          ))}
        </div>
      </div>
      <div className="card-surface mt-3 overflow-hidden">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center gap-2.5 border-b border-border px-4 py-3 last:border-0"><Skeleton className="size-4 shrink-0" /><Skeleton className="h-3.5 w-32" /><Skeleton className="ml-auto size-4 shrink-0" /></div>
        ))}
      </div>
      <Skeleton className="mt-3 h-11 w-full rounded-lg" />
    </div>
  );
}

/** 设置页骨架 */
export function SettingsPageSkeleton() {
  return (
    <div className="page-wrap max-w-3xl py-4 md:hidden">
      <div className="card-surface grid h-12 grid-cols-[1fr_auto_1fr] items-center px-3">
        <Skeleton className="size-5" />
        <Skeleton className="h-4 w-16 justify-self-center" />
        <Skeleton className="h-3.5 w-8 justify-self-end" />
      </div>
      {[4, 3, 4].map((rows, s) => (
        <div key={s} className="card-surface mt-2 overflow-hidden">
          <Skeleton className="mx-4 mb-1 mt-3 h-2.5 w-16" />
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-0">
              <Skeleton className="h-3 w-16 shrink-0" />
              <Skeleton className="ml-auto h-3 w-24" />
              <Skeleton className="size-3.5 shrink-0" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** 消息中心骨架 */
export function NotifyPageSkeleton() {
  return (
    <div className="page-wrap py-6">
      <Skeleton className="h-5 w-20" />
      <Skeleton className="mt-2 h-3 w-40" />
      <div className="card-surface mt-4 overflow-hidden">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex gap-2.5 border-b border-border px-4 py-3.5 last:border-0">
            <Skeleton className="size-8 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-3 w-1/3" />
              <Skeleton className="h-3 w-3/4" />
              <Skeleton className="h-2.5 w-16" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ChatListSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-2.5 border-b border-border/60 p-3">
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-2.5 w-3/4" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** 私信页骨架 */
export function ChatPageSkeleton() {
  return (
    <div className="page-wrap py-4">
      <div className="grid h-[calc(100dvh-180px)] min-h-[440px] overflow-hidden rounded-lg border border-border bg-card md:h-[calc(100dvh-140px)] md:grid-cols-[280px_minmax(0,1fr)]">
        <div className="flex min-h-0 flex-col border-border md:border-r">
          <div className="flex border-b border-border p-2">
            <Skeleton className="h-8 flex-1" />
            <Skeleton className="ml-2 h-8 flex-1" />
          </div>
          <div className="min-h-0 flex-1 overflow-hidden"><ChatListSkeleton /></div>
        </div>
        <div className="hidden min-h-0 flex-col md:flex">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2.5"><Skeleton className="size-7 rounded-full" /><Skeleton className="h-3.5 w-24" /></div>
          <div className="min-h-0 flex-1 space-y-3 bg-muted/40 p-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className={cn('flex gap-2', i % 2 ? 'flex-row-reverse' : '')}>
                <Skeleton className="size-7 shrink-0 rounded-full" />
                <Skeleton className={cn('h-10 rounded-lg', i % 2 ? 'w-2/5' : 'w-1/2')} />
              </div>
            ))}
          </div>
          <div className="border-t border-border p-3"><Skeleton className="h-9 w-full" /></div>
        </div>
      </div>
    </div>
  );
}

/** 搜索结果骨架 */
export function SearchResultsSkeleton() {
  return <div className="mt-4 space-y-4"><PostListSkeleton count={3} /></div>;
}

/* ===== 全站框架（顶部栏 / 页脚）骨架：init 未返回时占位，尺寸与真实内容对齐 ===== */

/** 顶部栏 Logo 占位：32px 高 logo + 站名条（15px 半粗，仅 sm+ 显示），放在与真实 Logo 相同的 gap-2 容器内 */
export function HeaderLogoSkeleton() {
  return (
    <>
      <Skeleton className="size-8 shrink-0 rounded-md" />
      <Skeleton className="hidden h-4 w-28 sm:block" />
    </>
  );
}

/** 顶部栏导航占位：6 个圆角条，宽度近似默认导航（首页/图文瀑布流/文章频道/视频频道/留言墙/创作者中心），置于 nav 的 gap-1 容器内 */
export function HeaderNavSkeleton() {
  const widths = ['w-12', 'w-20', 'w-16', 'w-16', 'w-14', 'w-20'];
  return <>{widths.map((w, i) => <Skeleton key={i} className={cn('h-8 shrink-0 rounded-md', w)} />)}</>;
}

/** 顶部栏用户区占位：桌面 = 32px 圆头像 + 下拉箭头（与登录态触发器同宽）；移动 = 36px 高登录按钮位，避免登录态回包前后闪变 */
export function HeaderUserSkeleton() {
  return (
    <span className="ml-0.5 flex items-center gap-0.5">
      <Skeleton className="size-8 shrink-0 rounded-full max-md:hidden" />
      <Skeleton className="size-3.5 shrink-0 max-md:hidden" />
      <Skeleton className="h-9 w-[60px] shrink-0 rounded-md md:hidden" />
    </span>
  );
}

/** 页脚骨架：与 Footer 同构 —— 标语行 32px + 描述行 16px + 右侧链接条 + 分割线下版权/备案两行（各 24px），移动端随真实页脚一起隐藏 */
export function FooterSkeleton() {
  return (
    <footer className="site-footer mt-10 border-t max-md:hidden">
      <div className="page-wrap py-8">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <Skeleton className="h-8 w-32 max-w-full" />
            <Skeleton className="mt-1 h-4 w-56 max-w-full" />
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2">
            {['w-8', 'w-14', 'w-12', 'w-14', 'w-8', 'w-14', 'w-8'].map((w, i) => <Skeleton key={i} className={cn('h-4', w)} />)}
          </div>
        </div>
        <div className="mt-6 border-t border-border pt-4">
          <div className="flex h-6 items-center"><Skeleton className="h-3 w-72 max-w-full" /></div>
          <div className="flex h-6 items-center"><Skeleton className="h-3 w-44" /></div>
        </div>
      </div>
    </footer>
  );
}
