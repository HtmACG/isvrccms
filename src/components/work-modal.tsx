'use client';
import { CommentCount } from '@/components/comment-count';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Bookmark, ChevronLeft, ChevronRight, Flag, Heart, MessageCircle, Share2, X } from 'lucide-react';
import { toast } from 'sonner';
import { useSite } from '@/components/site-provider';
import { useAuth } from '@/components/auth-provider';
import { UserAvatar } from '@/components/user-avatar';
import { DetailError } from '@/components/empty-state';
import { MediaImage } from '@/components/media-image';
import { Button } from '@/components/ui/button';
import { api, post } from '@/lib/client';
import type { Content } from '@/lib/types';
import { cn, formatCount, formatDate } from '@/lib/utils';
import { useLoginDialog } from '@/components/site/login-dialog';
import { useShareSheet } from '@/components/site/share-sheet';
import { RichContent } from '@/components/rich-content';
import { CommentSection, ReportDialog } from '@/components/content-detail';

interface DetailData { content: Content; related: Content[]; vote: any }

/**
 * 旧版小红书式图文查看弹窗：左侧图片轮播 + 右侧作者/正文/评论，底部互动栏。
 * 桌面端瀑布流点击就地打开；/work/[id] 直达时以同版式页面态呈现（WorkNotePage）。
 */
export function WorkModal({ id, onClose }: { id: number; onClose: () => void }) {
  return (
    <DialogPrimitive.Root open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogPrimitive.Portal>
        <div className="modal-layer">
          <DialogPrimitive.Overlay className="overlay-anim pointer-events-auto absolute inset-0 bg-background/70" />
          <div className="absolute inset-0 flex items-center justify-center p-4 max-md:items-end max-md:p-0">
            <DialogPrimitive.Content
              aria-label="图文详情"
              className="dialog-anim pointer-events-auto relative z-10 flex h-[min(720px,calc(100dvh-48px))] w-full min-w-0 max-w-[1040px] flex-col overflow-hidden rounded-xl bg-card shadow-pop-lg outline-none max-md:h-dvh max-md:max-w-none max-md:rounded-none md:grid md:grid-cols-[minmax(0,1fr)_380px]"
            >
              <DialogPrimitive.Title className="sr-only">图文详情</DialogPrimitive.Title>
              <NotePanel id={id} />
              <DialogPrimitive.Close
                aria-label="关闭"
                className="absolute left-4 top-4 z-10 grid size-9 place-items-center rounded-full border border-white/10 bg-black/40 text-white backdrop-blur-sm transition-colors hover:bg-black/60"
              >
                <X className="size-4" />
              </DialogPrimitive.Close>
            </DialogPrimitive.Content>
          </div>
        </div>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** 直达 /work/[id] 的桌面页面态：同一版式，不带遮罩，附返回入口 */
export function WorkNotePage({ id }: { id: number }) {
  const router = useRouter();
  return (
    <div className="page-wrap py-4">
      <button onClick={() => (window.history.length > 1 ? router.back() : router.push('/explore'))} className="mb-3 inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="size-3.5" />返回
      </button>
      <div className="flex h-[calc(100dvh-150px)] min-h-[520px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-card max-md:h-[calc(100dvh-110px)] max-md:min-h-[480px] md:grid md:grid-cols-[minmax(0,1fr)_380px]">
        <NotePanel id={id} />
      </div>
    </div>
  );
}

function NotePanel({ id }: { id: number }) {
  const { user } = useAuth();
  const site = useSite();
  // 后台「关闭全局评论区」时，作品弹窗同步隐藏评论区与评论入口
  const commentsOpen = site?.features.comment !== false;
  const { openLogin } = useLoginDialog();
  const { share: openShare } = useShareSheet();
  const preview = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('preview') === '1';
  const detail = useQuery({ queryKey: ['content', 'work', String(id), user?.id, preview], queryFn: () => api<DetailData>('/contents/' + id + '?preview=' + Number(preview)) });
  const [content, setContent] = React.useState<Content | null>(() => detail.data?.content ?? null);
  const [index, setIndex] = React.useState(0);
  const [reportOpen, setReportOpen] = React.useState(false);
  const touchX = React.useRef<number | null>(null);
  React.useLayoutEffect(() => { setContent(detail.data?.content ?? null); }, [detail.data]);
  React.useEffect(() => { setIndex(0); }, [id]);

  const gallery = content ? (content.images.length ? content.images : content.cover ? [content.cover] : []) : [];
  const safeIndex = Math.min(index, Math.max(0, gallery.length - 1));
  const prev = React.useCallback(() => setIndex((i) => (i - 1 + gallery.length) % gallery.length), [gallery.length]);
  const next = React.useCallback(() => setIndex((i) => (i + 1) % gallery.length), [gallery.length]);

  // 键盘 ← → 切换图片；输入框内不拦截
  React.useEffect(() => {
    if (gallery.length < 2) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.isContentEditable)) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [gallery.length, prev, next]);

  if (detail.isLoading || (!detail.isError && detail.data?.content && content?.id !== detail.data.content.id)) {
    return (
      <>
        <div className="animate-pulse bg-[#101114]" />
        <div className="space-y-3 border-l border-border p-5">
          <div className="flex items-center gap-2.5"><div className="size-9 animate-pulse rounded-full bg-muted" /><div className="h-3 w-24 animate-pulse rounded-sm bg-muted" /></div>
          <div className="h-4 w-3/4 animate-pulse rounded-sm bg-muted" />
          <div className="h-3 w-full animate-pulse rounded-sm bg-muted" />
          <div className="h-3 w-2/3 animate-pulse rounded-sm bg-muted" />
        </div>
      </>
    );
  }
  if (detail.isError || !content) {
    return <DetailError compact error={detail.error} retry={() => void detail.refetch()} login={() => openLogin()} />;
  }
  const author = content.author;
  const published = content.status === 'published';
  const loginNext = () => openLogin();
  const act = async (action: 'like' | 'favorite') => {
    if (!user) return loginNext();
    try {
      const data = await post<{ liked?: boolean; favorited?: boolean; count: number }>('/interactions', { action, targetId: content.id, active: action === 'like' ? !content.liked : !content.favorited });
      setContent((c) => c ? action === 'like' ? { ...c, liked: data.liked, like_count: data.count } : { ...c, favorited: data.favorited, favorite_count: data.count } : c);
    } catch (e) { toast.error((e as Error).message); }
  };
  const follow = async () => {
    if (!user) return loginNext();
    try {
      const data = await post<{ followed: boolean }>('/interactions', { action: 'follow', targetType: 'user', targetId: author?.id });
      if (author) setContent({ ...content, author: { ...author, followed: data.followed } });
    } catch (e) { toast.error((e as Error).message); }
  };
  const share = () => openShare({ url: `${location.origin}/work/${content.id}`, title: content.title });

  return (
    <>
      {/* 左：图片轮播（深色展台，突出作品本身） */}
      <div
        className="group relative flex min-h-0 items-center justify-center bg-[#101114] max-md:h-[42dvh] max-md:shrink-0"
        style={{ touchAction: 'pan-y' }}
        onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => { const dx = e.changedTouches[0].clientX - (touchX.current ?? e.changedTouches[0].clientX); touchX.current = null; if (gallery.length > 1 && Math.abs(dx) > 40) (dx < 0 ? next : prev)(); }}
      >
        {gallery.length ? (
          <MediaImage key={safeIndex} src={gallery[safeIndex]} alt={content.title || ''} dark sizes="(max-width: 768px) 100vw, 60vw" className="max-h-full max-w-full select-none object-contain" draggable={false} />
        ) : (
          <div className="text-center"><img src="/brand/frame.png" alt="" className="mx-auto h-20 w-auto" /><p className="mt-2 text-xs text-white/60">暂无图片</p></div>
        )}
        {gallery.length > 1 ? (
          <>
            <span className="stat-num absolute right-3 top-3 rounded-md bg-black/50 px-1.5 py-0.5 text-xs leading-4 text-white backdrop-blur-sm">{safeIndex + 1}/{gallery.length}</span>
            <button onClick={prev} aria-label="上一张" className="absolute left-3 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full border border-white/10 bg-black/40 text-white backdrop-blur-sm transition-opacity hover:bg-black/60 opacity-0 focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100">
              <ChevronLeft className="size-4" />
            </button>
            <button onClick={next} aria-label="下一张" className="absolute right-3 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full border border-white/10 bg-black/40 text-white backdrop-blur-sm transition-opacity hover:bg-black/60 opacity-0 focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100">
              <ChevronRight className="size-4" />
            </button>
            <div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5">
              {gallery.map((src, i) => (
                <button key={`${src}-${i}`} onClick={() => setIndex(i)} aria-label={`查看第 ${i + 1} 张`} className="p-1">
                  <span className={cn('block size-1.5 rounded-full transition-colors', i === safeIndex ? 'bg-white' : 'bg-white/35 hover:bg-white/60')} />
                </button>
              ))}
            </div>
          </>
        ) : null}
      </div>
      {/* 右：作者 / 正文 / 评论 / 互动栏 */}
      <div className="flex min-h-0 flex-col border-l border-border max-md:flex-1 max-md:border-l-0 max-md:border-t">
        <div className="flex shrink-0 items-center gap-2.5 border-b border-border px-4 py-3">
          <UserAvatar user={author} size={34} link />
          <div className="min-w-0 flex-1">
            <Link href={`/furid/${author?.fur_id}`} className="block truncate text-sm font-medium hover:text-primary">{author?.nickname || '匿名'}</Link>
            {author?.certified ? <span className="text-[10px] text-admin">已认证</span> : null}
          </div>
          {author && user?.id !== author.id ? (
            <Button size="sm" variant={author.followed ? 'secondary' : 'default'} className="h-7 rounded-full px-3.5 text-xs" onClick={follow}>{author.followed ? '已关注' : '关注'}</Button>
          ) : null}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          <h1 className="text-[17px] font-semibold leading-7 [overflow-wrap:anywhere]">{content.title || '未命名图文'}</h1>
          {content.content ? <RichContent html={content.content} className="rich-text mt-2 !text-[13.5px] !leading-7" /> : null}
          {(content.category || content.tags?.length) ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {content.category ? <Link href={`/category/${content.category.slug}`} className="rounded-sm bg-accent px-1.5 py-0.5 text-xs leading-4 text-accent-foreground">{content.category.name}</Link> : null}
              {content.tags?.map((tag) => <Link key={tag.id} href={`/tag/${tag.id}`} className="text-[12px] text-admin hover:underline">#{tag.name}</Link>)}
            </div>
          ) : null}
          <p className="stat-num mt-3 text-xs text-muted-foreground">
            {published && content.published_at ? formatDate(content.published_at) : '创建于 ' + formatDate(content.created_at)}
            {content.ip_location ? ` · IP属地：${content.ip_location}` : ''}
            {content.location ? ` · ${content.location}` : ''}
          </p>
          {published && commentsOpen ? <div className="mt-4 border-t border-border">
            <CommentSection key={content.id} contentId={content.id} enabled={Boolean(content.allow_comment)} modal />
          </div> : null}
        </div>
        {published && <div className="flex shrink-0 items-center gap-2.5 border-t border-border px-4 py-2.5 text-[12px] text-muted-foreground">
          {(site?.features.like !== false || content.liked) && <button onClick={() => act('like')} className={cn('stat-num inline-flex items-center gap-1 rounded-full px-3 py-1.5 transition-colors', content.liked ? 'bg-accent text-primary' : 'bg-muted hover:text-primary')} aria-label="喜欢">
            <Heart className={cn('size-[18px]', content.liked && 'fill-current')} />{formatCount(content.like_count)}
          </button>}
          {(site?.features.favorite !== false || content.favorited) && <button onClick={() => act('favorite')} className={cn('stat-num inline-flex items-center gap-1 rounded-full px-3 py-1.5 transition-colors', content.favorited ? 'bg-accent text-primary' : 'bg-muted hover:text-primary')} aria-label="收藏">
            <Bookmark className={cn('size-[18px]', content.favorited && 'fill-current')} />{formatCount(content.favorite_count)}
          </button>}
          {commentsOpen ? <button onClick={() => document.getElementById('comments')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className="stat-num inline-flex items-center gap-1 p-1.5 transition-colors hover:text-primary" aria-label="评论">
            <MessageCircle className="size-[18px]" /><CommentCount item={content} />
          </button> : null}
          {(site?.features.share !== false) && <button onClick={share} className="ml-auto inline-flex items-center gap-1 transition-colors hover:text-primary" aria-label="分享">
            <Share2 className="size-[18px]" />分享
          </button>}
          <button onClick={() => setReportOpen(true)} className="inline-flex items-center p-1.5 transition-colors hover:text-primary" aria-label="举报">
            <Flag className="size-4" />
          </button>
        </div>}
        <ReportDialog open={reportOpen} onOpenChange={setReportOpen} targetId={content.id} />
      </div>
    </>
  );
}