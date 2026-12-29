'use client';
import * as React from 'react';
import Link from 'next/link';
import { Bookmark, Flag, Heart, MessageCircle, MoreHorizontal, Share2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/auth-provider';
import { UserAvatar } from '@/components/user-avatar';
import { Dialog, DialogContent, DialogTitle, SHEET_CLASS } from '@/components/ui/dialog';
import { SheetHandle } from './site/sheet-handle';
import { ReportDialog } from '@/components/content-detail';
import { useShareSheet } from '@/components/site/share-sheet';
import { useSite } from '@/components/site-provider';
import { post } from '@/lib/client';
import type { Content } from '@/lib/types';
import { cn, formatCount, timeAgo } from '@/lib/utils';
import { VideoPlayer } from '@/components/video-player';
import { WorkModal } from '@/components/work-modal';
import { useDesktopViewport } from '@/components/image-viewer';
import { MediaImage } from '@/components/media-image';

export function contentHref(content: Content) {
  if (content.type === 'article') return `/article/${content.slug}`;
  if (content.type === 'work') return `/work/${content.id}`;
  if (content.type === 'video') return `/video/${content.id}`;
  return `/detail/${content.id}`;
}

export function PostCard({ content: initial }: { content: Content }) {
  const { user } = useAuth();
  const [content, setContent] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);
  const [viewOpen, setViewOpen] = React.useState(false);
  const [moreOpen, setMoreOpen] = React.useState(false);
  const [reportOpen, setReportOpen] = React.useState(false);
  const { share: openShare } = useShareSheet();
  const desktop = useDesktopViewport();
  const site = useSite();
  const newTab = site?.features?.linkBlank === true;
  // 桌面端图文就地弹窗查看（旧版小红书式），移动端仍进详情页；
  // 后台开了「新窗口打开」时不再弹窗，直接开新页面 —— 否则一次点击会同时弹窗 + 开新窗口
  const openWork = content.type === 'work' && desktop && !newTab ? (e: React.MouseEvent) => { e.preventDefault(); setViewOpen(true); } : undefined;
  const images = content.images?.length ? content.images : content.cover ? [content.cover] : [];
  const act = async (action: 'like' | 'favorite') => {
    if (!user) { toast.error('请先登录'); return; }
    if (busy) return;
    setBusy(true);
    try {
      const data = await post<{ liked?: boolean; favorited?: boolean; count: number }>('/interactions', { action, targetId: content.id, active: action === 'like' ? !content.liked : !content.favorited });
      setContent((c) => action === 'like' ? { ...c, liked: data.liked, like_count: data.count } : { ...c, favorited: data.favorited, favorite_count: data.count });
    } catch (error) { toast.error((error as Error).message); }
    finally { setBusy(false); }
  };
  const share = () => openShare({ url: `${location.origin}${contentHref(content)}`, title: content.title });
  return (
    <article className="post-card card-surface p-4">
      <div className="flex items-center gap-2.5">
        <UserAvatar user={content.author} size={34} link badges />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <Link href={`/furid/${content.author?.fur_id || ''}`} className="truncate text-[13px] font-medium hover:text-primary">{content.author?.nickname || '匿名'}</Link>
          </div>
          <p className="text-[11px] text-muted-foreground">{timeAgo(content.published_at || content.created_at)}{content.ip_location ? ` · IP属地：${content.ip_location}` : ''}{content.location ? ` · ${content.location}` : ''}</p>
        </div>
        <button className="rounded-md p-1.5 text-muted-foreground hover:bg-muted max-md:p-2" aria-label="更多" onClick={() => setMoreOpen(true)}><MoreHorizontal className="size-4" /></button>
      </div>
      <Link href={contentHref(content)} onClick={openWork} data-inplace={openWork ? '1' : undefined} className="mt-2.5 block">
        <h2 className="text-[15px] font-semibold leading-6 hover:text-primary">
          {content.is_pinned ? <span className="mr-1.5 inline-block -translate-y-px rounded-[3px] bg-primary px-1.5 text-[10px] font-semibold leading-4 text-white">置顶</span> : null}
          {content.is_official ? <span className="mr-1.5 inline-block -translate-y-px rounded-[3px] bg-admin px-1.5 text-[10px] font-semibold leading-4 text-white">官方</span> : null}
          {content.title}
        </h2>
        {content.summary ? <p className="mt-1 line-clamp-2 text-[13px] leading-6 text-muted-foreground">{content.summary}</p> : null}
      </Link>
      {content.type === 'video' && content.video_url ? (
        <VideoPlayer src={content.video_url} poster={content.cover || undefined} className="mt-2.5 aspect-video max-h-[420px] w-full" />
      ) : images.length ? (
        <div className={cn('mt-2.5 grid gap-1 overflow-hidden rounded-md', images.length === 1 ? 'grid-cols-1' : images.length === 2 ? 'grid-cols-2' : 'grid-cols-3')}>
          {images.slice(0, 9).map((src, i) => (
            <Link key={`${src}-${i}`} href={contentHref(content)} onClick={openWork} data-inplace={openWork ? '1' : undefined} className={images.length === 1 ? 'block' : 'aspect-square overflow-hidden bg-muted'}>
              <MediaImage src={src} alt="" loading="lazy" sizes={images.length === 1 ? '(max-width: 640px) 92vw, 560px' : '(max-width: 640px) 30vw, 180px'} thumbSquare={images.length > 1} className={images.length === 1 ? 'max-h-[420px] w-full object-cover' : 'size-full object-cover'} fallbackClassName={images.length === 1 ? 'aspect-[4/3]' : undefined} />
            </Link>
          ))}
        </div>
      ) : null}
      {(content.category || content.tags?.length) ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {content.category ? <Link href={`/category/${content.category.slug}`} className="rounded-sm bg-accent px-1.5 py-0.5 text-[11px] leading-4 text-accent-foreground">{content.category.name}</Link> : null}
          {content.tags?.slice(0, 3).map((tag) => <Link key={tag.id} href={`/tag/${tag.id}`} className="text-[11px] text-muted-foreground hover:text-primary">#{tag.name}</Link>)}
        </div>
      ) : null}
      <div className="post-actions mt-3 flex items-center gap-5 border-t border-border pt-2.5 text-[12px] text-muted-foreground">
        {(site?.features.like !== false || content.liked) && <button aria-label="喜欢" aria-pressed={!!content.liked} onClick={() => act('like')} className={cn('stat-num inline-flex items-center gap-1 hover:text-primary max-md:py-1.5', content.liked && 'text-primary')}><Heart className={cn('size-4', content.liked && 'fill-current')} />{formatCount(content.like_count)}</button>}
        <Link aria-label="评论" href={`${contentHref(content)}#comments`} className="stat-num inline-flex items-center gap-1 hover:text-primary max-md:py-1.5"><MessageCircle className="size-4" />{formatCount(content.comment_count)}</Link>
        {(site?.features.favorite !== false || content.favorited) && <button aria-label="收藏" aria-pressed={!!content.favorited} onClick={() => act('favorite')} className={cn('stat-num inline-flex items-center gap-1 hover:text-primary max-md:py-1.5', content.favorited && 'text-primary')}><Bookmark className={cn('size-4', content.favorited && 'fill-current')} />{formatCount(content.favorite_count)}</button>}
        {(site?.features.share !== false) && <button onClick={share} className="ml-auto inline-flex items-center gap-1 hover:text-primary"><Share2 className="size-4" />分享</button>}
      </div>
      {viewOpen ? <WorkModal id={content.id} onClose={() => setViewOpen(false)} /> : null}
      <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
        {/* PC 居中态：显示标题行给关闭按钮留位、隐藏移动端拖拽条；禁用自动聚焦，避免首行焦点描边被圆角容器裁成一条杂线 */}
        <DialogContent className={cn('max-w-sm gap-0 p-0', SHEET_CLASS)} onOpenAutoFocus={(e) => e.preventDefault()}>
          <DialogTitle className="sr-only md:not-sr-only md:block md:px-4 md:pb-1.5 md:pt-3.5 md:text-sm">内容操作</DialogTitle>
          <SheetHandle close={() => setMoreOpen(false)} />
          <div className="m-2 overflow-hidden rounded-lg bg-muted/60">
            {(site?.features.like !== false || content.liked) && <button onClick={() => { act('like'); setMoreOpen(false); }} className="flex w-full items-center gap-3 border-b border-border/60 px-4 py-3.5 text-sm transition-colors active:bg-muted hover:bg-muted focus-visible:bg-muted focus-visible:outline-none">
              <Heart className={cn('size-4', content.liked ? 'fill-current text-primary' : 'text-muted-foreground')} />{content.liked ? '取消喜欢' : '喜欢'}
            </button>}
            {(site?.features.favorite !== false || content.favorited) && <button onClick={() => { act('favorite'); setMoreOpen(false); }} className="flex w-full items-center gap-3 border-b border-border/60 px-4 py-3.5 text-sm transition-colors active:bg-muted hover:bg-muted focus-visible:bg-muted focus-visible:outline-none">
              <Bookmark className={cn('size-4', content.favorited ? 'fill-current text-primary' : 'text-muted-foreground')} />{content.favorited ? '取消收藏' : '收藏'}
            </button>}
            {(site?.features.share !== false) && <button onClick={() => { setMoreOpen(false); share(); }} className="flex w-full items-center gap-3 px-4 py-3.5 text-sm transition-colors active:bg-muted hover:bg-muted focus-visible:bg-muted focus-visible:outline-none">
              <Share2 className="size-4 text-muted-foreground" />分享
            </button>}
          </div>
          <div className="mx-2 mb-2 overflow-hidden rounded-lg bg-muted/60">
            <button onClick={() => { setMoreOpen(false); setReportOpen(true); }} className="flex w-full items-center gap-3 px-4 py-3.5 text-sm text-primary transition-colors active:bg-muted hover:bg-muted focus-visible:bg-muted focus-visible:outline-none">
              <Flag className="size-4" />举报
            </button>
          </div>
        </DialogContent>
      </Dialog>
      <ReportDialog open={reportOpen} onOpenChange={setReportOpen} targetId={content.id} />
    </article>
  );
}