'use client';
import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useFollow, useReactions } from './use-reactions';
import { useCommentCount } from './comment-count';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { AtSign, Bookmark, ChevronRight, Eye, Heart, MessageCircle, MoreHorizontal, PenLine, Send, Share2, Tag, X, SmilePlus } from 'lucide-react';
import { toast } from 'sonner';
import { useSite } from '@/components/site-provider';
import { useAuth } from '@/components/auth-provider';
import { UserAvatar } from '@/components/user-avatar';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogTitle, SHEET_CLASS } from '@/components/ui/dialog';
import { api, post } from '@/lib/client';
import type { Content, Comment, User } from '@/lib/types';
import { cn, formatCount, formatDate, timeAgo } from '@/lib/utils';
import { useLoginDialog } from '@/components/site/login-dialog';
import { useShareSheet } from '@/components/site/share-sheet';
import { VideoPlayer } from '@/components/video-player';
import { EmojiPicker, renderCommentContent } from '@/components/comment-emoji';
import { memberQuery, MentionPicker } from '@/components/mention-picker';
import { RichContent, TocCollapse, type TocItem } from '@/components/rich-content';
import { MainBlocks, WidgetList, useSideBlocks } from '@/components/site/widgets';
import { FloatingActions } from '@/components/site/floating-actions';
import { StickySide } from '@/components/site/sticky-side';
import { ImageViewer, useDesktopViewport } from '@/components/image-viewer';
import { DetailError, ListMore } from '@/components/empty-state';
import { MediaImage } from '@/components/media-image';
import { DetailPageSkeleton } from '@/components/skeletons';

interface AdjacentArticle { id: number; title: string | null; slug: string }
interface DetailData { content: Content; related: Content[]; vote: any; prev?: AdjacentArticle | null; next?: AdjacentArticle | null }

export function ContentDetail({ type, initial }: { type: Content['type']; initial?: Content }) {
  const params = useParams<{ id?: string; slug?: string }>();
  const key = params.id || params.slug || '';
  const { user, loading } = useAuth();
  const site = useSite();
  // 后台「关闭全局评论区」优先于单篇内容的评论开关
  const commentsOpen = site?.features.comment !== false;
  const { openLogin } = useLoginDialog();
  const { share: openShare } = useShareSheet();
  const preview = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('preview') === '1';
  const placeholder = React.useMemo(() => initial && !preview ? { content:initial, related:[], vote:null } : undefined, [initial, preview]);
  const detail = useQuery<DetailData>({ enabled: !loading, placeholderData: placeholder, queryKey: ['content', type, key, user?.id, preview], queryFn: () => api<DetailData>(`/contents/${key}` + '?preview=' + Number(preview) + (params.slug ? '&type=' + type : '')) });
  const authorId = detail.data?.content?.author?.id;
  const authorProfile = useQuery({
    queryKey: ['author-profile', authorId, user?.id],
    queryFn: () => api<{ user: User; contents: Content[]; articles: Content[] }>(`/users/${authorId}?recent=1`),
    enabled: !loading && Boolean(authorId),
  });
  const [content, setContent] = React.useState<Content | null>(() => detail.data?.content ?? null);
  const [reportOpen, setReportOpen] = React.useState(false);
  const [toc, setToc] = React.useState<TocItem[]>([]);
  const [viewer, setViewer] = React.useState<number | null>(null);
  const desktop = useDesktopViewport();
  const pageKey = type === 'article' ? 'article' : type === 'work' ? 'work' : 'detail';
  // 阅读模式仅用于文章详情：隐藏文章外内容、拉宽文章、切换护眼配色；Esc 或再次点击按钮退出
  const [reading, setReading] = React.useState(false);
  const canRead = type === 'article';
  React.useEffect(() => {
    if (!canRead) { setReading(false); return; }
    const root = document.documentElement;
    if (reading) root.classList.add('reading-mode');
    else root.classList.remove('reading-mode');
    return () => root.classList.remove('reading-mode');
  }, [reading, canRead]);
  React.useEffect(() => {
    if (!reading) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setReading(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [reading]);
  const sideBlocks = useSideBlocks(pageKey);
  React.useLayoutEffect(() => { setContent(detail.data?.content ?? null); }, [detail.data]);
  const react = useReactions(content, fields => setContent(prev => prev && prev.id === content?.id ? { ...prev, ...fields } : prev));
  const toggleFollow = useFollow();
  const commentCount = useCommentCount(content);
  if ((loading && !content) || detail.isLoading || (!detail.isError && detail.data?.content && content?.id !== detail.data.content.id)) return <DetailPageSkeleton />;
  if (detail.isError || !content) {
    return <DetailError error={detail.error} retry={() => void detail.refetch()} login={() => openLogin()} />;
  }
  const author = content.author;
  const published = content.status === 'published';
  const displayTime = published && content.published_at ? formatDate(content.published_at) : '创建于 ' + formatDate(content.created_at);
  const act = (action: 'like' | 'favorite') => {
    if (!user) return openLogin();
    void react(action);
  };
  const follow = () => {
    if (!user) return openLogin();
    if (!author) return;
    void toggleFollow('user', author.id, !author.followed, followed => {
      setContent(prev => prev?.author?.id === author.id ? { ...prev, author: { ...prev.author, followed } } : prev);
    });
  };
  const share = () => openShare({ url: location.href, title: content.title });
  const isVideo = type === 'video' && Boolean(content.video_url);
  const gallery = content.images.length ? content.images : content.cover ? [content.cover] : [];
  const widgetCtx = {
    content,
    related: detail.data?.related,
    toc,
    authorProfile: authorProfile.data,
    onReport: () => setReportOpen(true),
  };
  return (
    <div className={cn('page-wrap content-view py-4', reading && 'reading-wrap')} data-reading-active={reading ? 'true' : undefined}>
      {published && <FloatingActions
        content={{ ...content, comment_count: commentCount }}
        onLike={() => act('like')}
        onFavorite={() => act('favorite')}
        onShare={share}
        onReport={() => setReportOpen(true)}
        reading={canRead ? reading : undefined}
        onToggleReading={canRead ? () => setReading((v) => !v) : undefined}
      />}
      <div className={cn('grid gap-4', !reading && sideBlocks.length && 'lg:grid-cols-[minmax(0,1fr)_300px]')}>
        <div className="min-w-0">
          <div className={cn('card-surface p-4 sm:p-5', reading && 'reading-card')}>
            {type === 'article' ? (
              <nav aria-label="面包屑导航" data-reading-hide className="mb-3 flex min-w-0 items-center gap-1 border-b border-border pb-3 text-xs leading-5 text-muted-foreground">
                <Link href="/" className="inline-flex shrink-0 items-center py-1.5 -my-1.5 transition-colors hover:text-primary">首页</Link>
                <ChevronRight className="size-3.5 shrink-0 opacity-55" strokeWidth={1.8} />
                <Link href="/articles" className="inline-flex shrink-0 items-center py-1.5 -my-1.5 transition-colors hover:text-primary">文章</Link>
                {content.category ? (
                  <>
                    <ChevronRight className="size-3.5 shrink-0 opacity-55" strokeWidth={1.8} />
                    <Link href={`/category/${content.category.slug}`} className="max-w-[160px] truncate py-1.5 -my-1.5 transition-colors hover:text-primary">{content.category.name}</Link>
                  </>
                ) : null}
                <ChevronRight className="size-3.5 shrink-0 opacity-55" strokeWidth={1.8} />
                <span className="min-w-0 truncate text-secondary-foreground" aria-current="page">{content.title}</span>
              </nav>
            ) : null}
            {isVideo ? (
              <>
                <VideoPlayer src={content.video_url!} poster={content.cover || undefined} className="aspect-video w-full" />
                <h1 className="mt-4 text-[18px] font-semibold leading-7 [overflow-wrap:anywhere] sm:text-[20px]">{content.title}</h1>
                <p className="stat-num mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1"><Eye className="size-3.5" />{formatCount(content.view_count)} 播放</span>
                  <span>·</span><span>{displayTime}</span>
                  {content.ip_location ? <><span>·</span><span>IP属地：{content.ip_location}</span></> : null}
                  {content.location ? <><span>·</span><span>{content.location}</span></> : null}
                </p>
              </>
            ) : null}
            <div className={cn('flex items-center gap-2.5', isVideo && 'mt-4 border-t border-border pt-4')}>
              <UserAvatar user={author} size={36} link badges />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <Link href={`/furid/${author?.fur_id}`} className="truncate text-sm font-medium hover:text-primary">{author?.nickname}</Link>
                </div>
                <p className="text-xs text-muted-foreground">{isVideo ? (author?.bio || '创作者') : `${displayTime}${content.ip_location ? ` · IP属地：${content.ip_location}` : ''}${content.location ? ` · ${content.location}` : ''}`}</p>
              </div>
              {author && user?.id !== author.id ? <Button size="sm" variant={author.followed ? 'secondary' : 'default'} className="h-7 px-3 text-xs max-md:relative max-md:h-7 max-md:shrink-0 max-md:rounded-md max-md:after:absolute max-md:after:inset-x-0 max-md:after:-inset-y-2 max-md:bg-accent max-md:text-xs max-md:text-primary-ink" aria-pressed={!!author.followed} onClick={follow}>{author.followed ? '已关注' : '关注'}</Button> : null}
              <button className="rounded-md p-1.5 text-muted-foreground hover:bg-muted max-md:grid max-md:size-11 max-md:shrink-0 max-md:place-items-center max-md:p-0 max-md:active:bg-muted" onClick={() => setReportOpen(true)} aria-label="更多操作"><MoreHorizontal className="size-4" /></button>
            </div>
            {!isVideo ? (
              <>
                <h1 className="mt-3 text-[22px] font-semibold leading-8 [overflow-wrap:anywhere] sm:text-[24px]">{content.title}</h1>
                {content.summary && (type === 'work' || content.summary !== content.content?.replace(/<[^>]*>/g, '').trim()) ? <p className="mt-2 text-sm leading-6 text-muted-foreground max-md:text-[15px] max-md:leading-7 max-md:text-secondary-foreground/85">{content.summary}</p> : null}
                {type === 'work' && gallery.length ? (
                  <div className="mt-4 space-y-2">
                    {gallery.map((src, i) => (
                      <MediaImage
                        key={`${src}-${i}`}
                        src={src}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        sizes="(max-width: 768px) 100vw, 720px"
                        data-gallery={i}
                        onClick={() => setViewer(i)}
                        className={cn('w-full rounded-md object-contain', desktop && 'cursor-zoom-in')}
                        fallbackClassName="aspect-[4/3]"
                      />
                    ))}
                  </div>
                ) : type === 'video' && content.video_url ? (
                  <VideoPlayer src={content.video_url} poster={content.cover || undefined} className="mt-4 aspect-video w-full" />
                ) : (
                  <>
                    <TocCollapse toc={toc} />
                    <RichContent html={content.content || ''} className="rich-text detail-copy mt-3" onToc={setToc} />
                    {type === 'post' && gallery.length > 0 && !/<img\b/i.test(content.content || '') ? (
                      <div className="mt-4 space-y-3">
                        {gallery.map((src, i) => (
                          <button type="button" key={i} aria-label={`预览配图 ${i + 1}`} onClick={() => setViewer(i)} className="mx-auto block max-w-full cursor-zoom-in overflow-hidden rounded-lg">
                            <MediaImage src={src} alt={content.title || '帖子配图'} loading="lazy" sizes="(max-width: 900px) 100vw, 804px" className="mx-auto block h-auto max-h-[75vh] max-w-full object-contain" />
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </>
                )}
              </>
            ) : content.content ? (
              <RichContent html={content.content} className="rich-text mt-3 text-sm" />
            ) : null}
            {(content.tags?.length || content.category) ? (
              <div className="mt-4 flex flex-wrap gap-2">
                {content.category ? <Link href={`/category/${content.category.slug}`} className="inline-flex items-center gap-1 rounded-sm bg-accent px-2 py-1 text-xs leading-4 text-accent-foreground transition-colors hover:text-primary max-md:px-2.5 max-md:py-1.5"><Tag className="size-3 shrink-0" />{content.category.name}</Link> : null}
                {content.tags?.map((tag) => <Link key={tag.id} href={`/tag/${tag.id}`} className="chip px-2 py-1 hover:text-primary max-md:px-2.5 max-md:py-1.5">#{tag.name}</Link>)}
              </div>
            ) : null}
            {published && <div className="detail-actions mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-2.5">
              {(site?.features.like !== false || content.liked) && <ActionButton active={content.liked} icon={<Heart className={cn('size-4', content.liked && 'fill-current')} />} count={content.like_count} label="喜欢" onClick={() => act('like')} />}
              {(site?.features.favorite !== false || content.favorited) && <ActionButton active={content.favorited} icon={<Bookmark className={cn('size-4', content.favorited && 'fill-current')} />} count={content.favorite_count} label="收藏" onClick={() => act('favorite')} />}
              {commentsOpen ? <ActionButton icon={<MessageCircle className="size-4" />} count={commentCount} label="评论" onClick={() => document.getElementById('comments')?.scrollIntoView({ behavior: 'smooth' })} /> : null}
              {(site?.features.share !== false) && <ActionButton icon={<Share2 className="size-4" />} count={content.share_count} label="分享" onClick={share} />}
              {!isVideo ? <span className="stat-num ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground"><Eye className="size-3.5" />{formatCount(content.view_count)}</span> : null}
            </div>}
          </div>
          {/* 文章页脚：上一篇 / 下一篇（评论区上方），按发布时间相邻的公开文章 */}
          {type === 'article' && (detail.data?.prev || detail.data?.next) ? (
            <nav aria-label="上一篇下一篇" data-reading-hide className="card-surface mt-4 grid grid-cols-1 divide-y divide-border text-xs sm:grid-cols-2 sm:divide-x sm:divide-y-0">
              <div className="flex min-w-0 flex-col justify-start gap-1 px-4 py-3 sm:px-5">
                <span className="shrink-0 text-muted-foreground">上一篇</span>
                {detail.data?.prev ? (
                  <Link href={`/article/${detail.data.prev.slug}`} className="sidebar-title transition-colors hover:text-primary-ink">{detail.data.prev.title || '无标题'}</Link>
                ) : <span className="truncate text-muted-foreground/70">已经是第一篇</span>}
              </div>
              <div className="flex min-w-0 flex-col justify-start gap-1 px-4 py-3 sm:px-5">
                <span className="shrink-0 text-muted-foreground">下一篇</span>
                {detail.data?.next ? (
                  <Link href={`/article/${detail.data.next.slug}`} className="sidebar-title transition-colors hover:text-primary-ink">{detail.data.next.title || '无标题'}</Link>
                ) : <span className="truncate text-muted-foreground/70">已经是最后一篇</span>}
              </div>
            </nav>
          ) : null}
          <div data-reading-hide>
            <MainBlocks page={pageKey} ctx={widgetCtx} className="mt-4" />
            {site?.features.vote !== false && detail.data?.vote ? <VoteBox readOnly={!published} vote={detail.data.vote} onVoted={() => detail.refetch()} /> : null}
            {published && commentsOpen ? <CommentSection key={content.id} contentId={content.id} enabled={Boolean(content.allow_comment)} /> : null}
          </div>
        </div>
        {/* 侧栏小工具只在桌面显示；手机模式（<lg 单栏）隐藏，避免掉到评论区下方占屏；阅读模式一并隐藏 */}
        {sideBlocks.length ? (
          <StickySide data-reading-hide className="hidden space-y-4 lg:sticky lg:block lg:self-start">
            <WidgetList page={pageKey} region="side" ctx={widgetCtx} />
          </StickySide>
        ) : null}
      </div>
      {viewer != null && gallery.length ? <ImageViewer images={gallery} index={viewer} onIndexChange={setViewer} onClose={() => setViewer(null)} /> : null}
      <ReportDialog open={reportOpen} onOpenChange={setReportOpen} targetId={content.id} />
    </div>
  );
}

function ActionButton({ icon, count, label, active, onClick }: { icon: React.ReactNode; count: number; label: string; active?: boolean; onClick: () => void }) {
  return (
    <button aria-label={label} aria-pressed={active} onClick={onClick} className={cn('stat-num inline-flex items-center gap-1.5 min-h-9 rounded-md px-2.5 text-sm text-secondary-foreground transition-colors hover:bg-muted hover:text-primary-ink max-md:min-h-9 max-md:px-3.5 max-md:text-sm max-md:active:bg-muted/50', active && 'bg-accent text-primary-ink')}>
      {icon}{formatCount(count)}<span className="hidden sm:inline">{label}</span>
    </button>
  );
}

function VoteBox({ vote, onVoted, readOnly }: { vote: any; readOnly: boolean; onVoted?: () => void }) {
  const { user } = useAuth();
  const site = useSite();
  const [selected, setSelected] = React.useState<number[]>(vote.voted || []);
  const [total, setTotal] = React.useState<number>(vote.total || 0);
  const voted = Boolean(vote.voted?.length);
  const submit = async () => {
    if (!user) return toast.error('请先登录');
    if (!selected.length) return toast.error('请选择选项');
    try {
      await post(`/votes/${vote.id}`, { optionIds: selected });
      toast.success('投票成功');
      setTotal((n) => n + 1);
      onVoted?.();
    } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <div className="card-surface mt-4 p-4">
      <h3 className="text-sm font-semibold">{vote.question}</h3>
      <div className="mt-4 space-y-3">
        {vote.options.map((option: any) => {
          const percent = total ? Math.round((option.vote_count / total) * 100) : 0;
          return (
            <button key={option.id} disabled={readOnly} onClick={() => !voted && setSelected(vote.vote_type === 'single' ? [option.id] : (s) => s.includes(option.id) ? s.filter((x) => x !== option.id) : [...s, option.id])} className={cn('relative w-full overflow-hidden rounded-md border px-3 py-2.5 text-left text-xs', selected.includes(option.id) ? 'border-primary text-primary' : 'border-border')}>
              <span className="absolute inset-y-0 left-0 bg-accent" style={{ width: `${percent}%` }} />
              <span className="stat-num relative flex justify-between"><span>{option.text}</span><span className="text-muted-foreground">{percent}%</span></span>
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground"><span>{total} 人参与{vote.deadline ? ` · ${formatDate(vote.deadline)} 截止` : ''}</span>{!readOnly && (!voted ? <Button size="sm" onClick={submit}>投票</Button> : <span>已投票</span>)}</div>
    </div>
  );
}

export function CommentSection({ contentId, enabled, modal = false }: { contentId: number; enabled: boolean; modal?: boolean }) {
  const { user } = useAuth();
  const site = useSite();
  const { openLogin } = useLoginDialog();
  const [value, setValue] = React.useState('');
  const [sending, setSending] = React.useState(false);
  const comments = React.useRef<HTMLElement>(null);
  const [replyTo, setReplyTo] = React.useState<Comment | null>(null);
  const [sort, setSort] = React.useState<'hot' | 'new'>('hot');
  const [picker, setPicker] = React.useState(false);
  const [pickerPlace, setPickerPlace] = React.useState<'up' | 'down'>('up');
  const [mention, setMention] = React.useState(false);
  const [mentionPlace, setMentionPlace] = React.useState<'up' | 'down'>('up');
  const [mentionQuery, setMentionQuery] = React.useState('');
  const mentionInput = React.useRef(false);
  const taRef = React.useRef<HTMLTextAreaElement>(null);
  const insert = (t: string) => {
    const el = taRef.current;
    if (!el) { setValue((v) => (v + t).slice(0, 2000)); return; }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? start;
    setValue((value.slice(0, start) + t + value.slice(end)).slice(0, 2000));
    requestAnimationFrame(() => { el.focus(); const pos = Math.min(start + t.length, 2000); el.setSelectionRange(pos, pos); });
  };
  const onChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const v = e.target.value;
    setValue(v);
    const before = v.slice(0, e.target.selectionStart ?? v.length);
    const m = /@([^@\s]{0,20})$/.exec(before);
    if (m) {
      mentionInput.current = true;
      setMentionQuery(m[1]);
      setMentionPlace(e.target.getBoundingClientRect().top < 320 ? 'down' : 'up');
      setMention(true);
      setPicker(false);
    } else if (mentionInput.current) {
      mentionInput.current = false;
      setMention(false);
    }
  };
  const pickMention = (u: User) => {
    const token = `@${u.nickname} `;
    if (mentionInput.current) {
      const el = taRef.current;
      const pos = el?.selectionStart ?? value.length;
      const next = (value.slice(0, pos).replace(/@[^@\s]{0,20}$/, token) + value.slice(pos)).slice(0, 2000);
      setValue(next);
      requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(Math.min(pos + token.length, 2000), Math.min(pos + token.length, 2000)); });
    } else insert(token);
    mentionInput.current = false;
    setMention(false);
  };
  const preview = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('preview') === '1';
  const cache = useQueryClient();
  const [target, setTarget] = React.useState(() => {
    const hash = typeof window !== 'undefined' && !modal ? location.hash : '';
    return Number(/^#comment-(\d{1,15})$/.exec(hash)?.[1] || 0);
  });
  const pendingFocus = React.useRef<number | null>(target);
  const url = `/contents/${contentId}/comments?sort=${sort}&preview=${Number(preview)}&limit=20`;
  const q = useInfiniteQuery({
    queryKey: ['comments', contentId, user?.id, url, target],
    initialPageParam: '',
    queryFn: ({ pageParam }) => api<CommentPage>(url + (pageParam ? '&cursor=' + encodeURIComponent(pageParam) : target ? '&target=' + target : '')),
    getNextPageParam: page => page.nextCursor,
    staleTime: 0,
  });
  const first = q.data?.pages[0];
  const total = first?.total;
  const rows = uniqueComments(q.data?.pages);
  React.useEffect(() => {
    if (total !== undefined) cache.setQueryData(['comment-count', contentId, user?.id], total);
  }, [cache, contentId, user?.id, total]);
  React.useEffect(() => {
    if (!first || pendingFocus.current === null) return;
    const id = pendingFocus.current;
    pendingFocus.current = null;
    const node = id && comments.current?.querySelector<HTMLElement>('#comment-' + id);
    if (node) {
      node.focus({ preventScroll: true });
      node.firstElementChild?.scrollIntoView({ block: 'center', behavior: 'instant' });
    } else if (id || location.hash === '#comments') {
      comments.current?.scrollIntoView({ block: 'start' });
    }
  }, [first]);
  const reply = (comment: Comment) => {
    if (!user) return openLogin();
    if (!enabled || sending) return;
    setReplyTo(comment);
    taRef.current?.focus({ preventScroll: true });
    requestAnimationFrame(() => taRef.current?.scrollIntoView({ block: 'center' }));
  };
  const submit = async () => {
    if (sending) return;
    if (!user) return toast.error('请先登录');
    if (!value.trim()) return;
    // 把 @昵称 转成 [at:fur_id:昵称] 令牌：渲染为成员主页链接，后端据此通知被@者
    let text = value.trim();
    try {
      setSending(true);
      if (text.includes('@')) {
        // 粘贴的昵称也需要解析。与选择面板合并请求，失败时保留草稿。
        const { following, followers } = await cache.fetchQuery(memberQuery(user.id));
        if (cache.getQueryData<User>(['auth'])?.id !== user.id) return;
        const pool = [...following, ...followers].sort((a, b) => b.nickname.length - a.nickname.length);
        for (const u of pool) text = text.split(`@${u.nickname}`).join(`[at:${u.fur_id}:${u.nickname}]`);
      }
      const saved = await post<Comment & { total?: number }>(`/contents/${contentId}/comments`, { content: text, parentId: replyTo?.id || null });
      pendingFocus.current = saved.id;
      if (saved.total !== undefined) cache.setQueryData(['comment-count', contentId, user?.id], saved.total);
      void cache.invalidateQueries({ queryKey: ['comments', contentId], refetchType: 'none' });
      void cache.invalidateQueries({ queryKey: ['profile'] });
      setTarget(saved.id);
      setValue(''); setReplyTo(null); toast.success('评论成功');
    } catch (e) { toast.error((e as Error).message); }
    finally { setSending(false); }
  };
  return (
    <section ref={comments} id="comments" className={modal ? 'pt-4' : 'card-surface mt-4 p-4 sm:p-5'}>
      <div className="flex items-center gap-4 pb-3 max-md:min-h-12 max-md:pb-0">
        <h2 className="text-base font-semibold">评论<span className="stat-num ml-1.5 text-xs font-normal text-muted-foreground">{total ?? cache.getQueryData<number>(['comment-count', contentId, user?.id])}</span></h2>
        {enabled ? (
          <div className="seg-tabs ml-auto">
            {([['hot', '按热度'], ['new', '按时间']] as const).map(([k, label]) => (
              <button key={k} onClick={() => { setTarget(0); setSort(k); }} data-active={sort === k} aria-pressed={sort === k}>{label}</button>
            ))}
          </div>
        ) : <span className="ml-auto text-xs text-muted-foreground">已关闭评论</span>}
      </div>
      {enabled ? (
        user ? (
          <div className="mt-4 flex gap-2.5 max-sm:[&>*:first-child]:hidden">
            <UserAvatar user={user} size={32} />
            <div className="min-w-0 flex-1 rounded-lg border border-border bg-muted/40 transition-all focus-within:border-primary/50 focus-within:bg-card focus-within:shadow-[0_0_0_3px_var(--accent)]">
              {replyTo && (
                <div className="flex min-w-0 items-center gap-2 border-b border-border/60 bg-accent/50 pl-3 text-xs text-primary-ink">
                  <span className="min-w-0 flex-1 truncate">回复 @{replyTo.user?.nickname}</span>
                  <button type="button" aria-label="取消回复" disabled={sending} onClick={() => setReplyTo(null)} className="grid size-9 shrink-0 place-items-center"><X className="size-4" /></button>
                </div>
              )}
              <Textarea ref={taRef} readOnly={sending} maxLength={2000} value={value} onChange={onChange} placeholder={replyTo ? '写下你的回复…' : '说说你的想法，输入 @ 可以提醒小伙伴...'} className="min-h-20 border-0 bg-transparent px-3.5 py-2.5 text-sm shadow-none focus:ring-0" />
              <div inert={sending} className="relative flex items-center gap-1 border-t border-border/60 px-2 py-1.5">
                <button type="button" aria-label="插入表情" aria-expanded={picker} title="表情" onClick={(e) => { setPickerPlace(e.currentTarget.getBoundingClientRect().top < 320 ? 'down' : 'up'); setPicker((v) => !v); setMention(false); }} className={cn('grid size-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground max-md:size-9', picker && 'bg-accent text-primary')}><SmilePlus className="size-4" /></button>
                <button type="button" aria-label="艾特成员" aria-expanded={mention} title="@ 粉丝或关注的人" onClick={(e) => { mentionInput.current = false; setMentionQuery(''); setMentionPlace(e.currentTarget.getBoundingClientRect().top < 320 ? 'down' : 'up'); setMention((v) => !v); setPicker(false); }} className={cn('grid size-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground max-md:size-9', mention && 'bg-accent text-primary')}><AtSign className="size-4" /></button>
                {picker ? <EmojiPicker onPick={insert} onClose={() => setPicker(false)} place={pickerPlace} /> : null}
                {mention ? <MentionPicker userId={user.id} onPick={pickMention} onClose={() => { setMention(false); mentionInput.current = false; }} place={mentionPlace} query={mentionQuery} /> : null}
                <span className="stat-num ml-auto shrink-0 text-xs text-muted-foreground/80">{value.length}/2000</span>
                <Button size="sm" className="h-7 px-3 max-md:h-9 max-md:px-4" disabled={sending || !value.trim()} onClick={submit}><Send className="size-3.5" />{sending ? '发送中' : '发送'}</Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="comment-guest flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/60 px-4 py-3">
            <p className="text-sm text-secondary-foreground">登录后参与评论</p>
            <div className="flex items-center gap-2">
              <Button size="sm" onClick={() => openLogin()}>登录</Button>
              <Button variant="ghost" size="sm" onClick={() => openLogin(undefined, 'register')}>快速注册</Button>
            </div>
          </div>
        )
      ) : null}
      <div className="mt-4">
        {q.isLoading ? (
          <div className="space-y-4">{[1, 2, 3].map((i) => <div key={i} className="flex gap-2.5"><div className="size-8 shrink-0 animate-pulse rounded-full bg-muted" /><div className="flex-1 space-y-2 pt-0.5"><div className="h-3 w-24 animate-pulse rounded-sm bg-muted" /><div className="h-3 w-full animate-pulse rounded-sm bg-muted" /><div className="h-3 w-2/3 animate-pulse rounded-sm bg-muted" /></div></div>)}</div>
        ) : q.isError && !first ? (
          <button onClick={() => q.refetch()} className="w-full py-4 text-sm text-primary">评论加载失败，点击重试</button>
        ) : rows.length ? (
          <>
            <div className="space-y-3">{rows.map((comment, i) => (
              <CommentItem key={comment.id} url={url} comment={comment} floor={target ? undefined : i + 1} depth={0} onReply={enabled ? reply : undefined} />
            ))}</div>
            <ListMore query={q} />
          </>
        ) : (
          <div className="py-8 text-center"><img src={enabled ? '/brand/sofa.png' : '/brand/empty.png'} alt="" className="mx-auto h-24 w-auto" /><p className="mt-2 text-xs text-muted-foreground">{enabled ? '还没有评论，快来抢沙发' : '作者已关闭评论'}</p></div>
        )}
      </div>
    </section>
  );
}

type CommentPage = { items: Comment[]; total?: number; nextCursor?: string | null };

function uniqueComments(pages?: CommentPage[]) {
  const items = new Map<number, Comment>();
  for (const page of pages ?? []) for (const item of page.items) items.set(item.id, item);
  return [...items.values()];
}

type CommentProps = { comment: Comment; url: string; onReply?: (c: Comment) => void; depth: number };

// 只有回复超出预取范围时才挂载续页控件。
function MoreReplies({ comment, url, onReply, depth }: CommentProps) {
  const { user } = useAuth();
  const query = useInfiniteQuery({
    queryKey: ['comments', comment.content_id, user?.id, url, 'replies', comment.id, comment.replyCursor],
    enabled: false,
    initialPageParam: comment.replyCursor ?? '',
    queryFn: ({ pageParam }) => api<CommentPage>(url + '&parent=' + comment.id + '&cursor=' + encodeURIComponent(pageParam)),
    getNextPageParam: page => page.nextCursor,
  });
  const seen = new Set(comment.replies?.map(c => c.id));
  return (
    <>
      {uniqueComments(query.data?.pages).filter(c => !seen.has(c.id)).map(c =>
        <CommentItem key={c.id} url={url} comment={c} onReply={onReply} depth={depth + 1} />)}
      {(!query.data || query.hasNextPage) && (
        <button type="button" disabled={query.isFetching} onClick={() => void query.fetchNextPage()}
          className="min-h-11 px-2 text-sm text-primary-ink">
          {query.isFetching ? '加载中…' : query.isError ? '加载失败，点击重试' : '查看更多回复'}
        </button>
      )}
    </>
  );
}

function CommentItem({ comment, url, onReply, floor, depth }: CommentProps & { floor?: number }) {
  const { user } = useAuth();
  const site = useSite();
  const { openLogin } = useLoginDialog();
  const [liking, setLiking] = React.useState(false);
  const [liked, setLiked] = React.useState(comment.liked);
  const [count, setCount] = React.useState(comment.like_count);
  const like = async () => {
    if (!user) { openLogin(); return; }
    if (liking) return;
    setLiking(true); setLiked(!liked); setCount(Math.max(0, count + (liked ? -1 : 1)));
    try {
      const data = await post<{ liked: boolean; count: number }>(`/comments/${comment.id}/like`, {active: !liked});
      setLiked(data.liked); setCount(data.count);
    } catch (e) { setLiked(liked); setCount(count); toast.error((e as Error).message); }
    finally { setLiking(false); }
  };
  return (
    <div id={'comment-' + comment.id} tabIndex={-1} className="scroll-mt-20 rounded-lg outline-none [&:focus>div:first-child]:rounded-md [&:focus>div:first-child]:bg-accent/70">
      <div className={cn('flex gap-2.5', depth > 0 && 'max-sm:gap-1.5')}>
        <UserAvatar user={comment.user} size={depth > 0 ? 24 : 32} link badges />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="min-w-0 truncate text-sm font-medium" title={comment.user?.nickname}>{comment.user?.nickname}</span>
            {comment.is_author ? <span title="作者" aria-label="作者" className="inline-flex size-[18px] shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground"><PenLine className="size-3" /></span> : null}
            {floor ? <span className="stat-num ml-auto shrink-0 text-xs text-muted-foreground">#{floor}</span> : null}
          </div>
          <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere] text-sm leading-6">{depth > 0 && comment.reply_to ? <span className="mr-1 inline-block max-w-full truncate align-top text-primary-ink max-sm:max-w-[55%]" title={comment.reply_to}>回复 @{comment.reply_to}：</span> : null}{renderCommentContent(comment.content, depth > 0 ? 'sm' : 'md')}</p>
          <div className="comment-meta flex items-center gap-x-2 text-xs text-muted-foreground max-sm:gap-x-1">
            <span className="stat-num shrink-0">{timeAgo(comment.created_at)}</span>
            {comment.ip_location ? <span className="truncate" title={comment.ip_location}><span className="max-sm:hidden">IP属地：</span>{comment.ip_location}</span> : null}
            <span className="ml-auto inline-flex shrink-0 items-center gap-1">
              {(site?.features.like !== false || liked) && <button aria-pressed={!!liked} disabled={liking} onClick={like} className={cn('stat-num inline-flex items-center justify-center gap-1 rounded-md hover:bg-muted hover:text-primary-ink', liked && 'text-primary')}><Heart className={cn('size-3.5', liked && 'fill-current')} />{count || '赞'}</button>}
              {onReply && <button onClick={() => onReply(comment)} className="inline-flex items-center justify-center gap-1 rounded-md hover:bg-muted hover:text-primary-ink"><MessageCircle className="size-3.5" />回复</button>}
            </span>
          </div>
        </div>
      </div>
      {comment.replies?.length || comment.replyCursor != null ? (
        <div className={cn('mt-1 space-y-1 rounded-lg', depth === 0 && 'bg-muted/60 px-2 pb-1 pt-2 sm:ml-[42px] sm:px-3')}>
          {comment.replies?.map(c => <CommentItem key={c.id} url={url} comment={c} onReply={onReply} depth={depth + 1} />)}
          {comment.replyCursor != null && <MoreReplies comment={comment} url={url} onReply={onReply} depth={depth} />}
        </div>
      ) : null}
    </div>
  );
}

export function ReportDialog({ open, onOpenChange, targetId, targetType = 'content', title = '举报内容' }: { open: boolean; onOpenChange: (v: boolean) => void; targetId: number; targetType?: 'content' | 'user'; title?: string }) {
  const [reason, setReason] = React.useState('不当内容');
  const [detail, setDetail] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  React.useEffect(() => { if (open) { setReason('不当内容'); setDetail(''); } }, [open]);
  const submit = async () => {
    if (submitting) return;
    setSubmitting(true);
    try { await post('/reports', { targetType, targetId, reason, detail: detail.trim() }); toast.success('举报已提交'); onOpenChange(false); }
    catch (e) { toast.error((e as Error).message); }
    finally { setSubmitting(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* 与全站弹窗同规格：max-w-sm 分组圆角块 + 移动端贴底抽屉拖拽条；单选指示器固定尺寸槽位保证对齐 */}
      <DialogContent className={cn('max-w-sm gap-0 p-0', SHEET_CLASS)} onOpenAutoFocus={(e) => e.preventDefault()}>
        <div className="mx-auto mt-3 h-1 w-9 rounded-full bg-muted md:hidden" />
        <div className="px-4 pb-2 pr-12 pt-3.5">
          <DialogTitle className="text-sm font-semibold">{title}</DialogTitle>
          <DialogDescription className="mt-0.5 text-xs">选择最符合的原因，我们会尽快核实处理。</DialogDescription>
        </div>
        <div role="radiogroup" aria-label="举报原因" className="m-2 overflow-hidden rounded-lg bg-muted/60">
          {['不当内容', '广告营销', '人身攻击', '侵权内容', '其他'].map((r) => (
            <button
              key={r}
              role="radio"
              aria-checked={reason === r}
              onClick={() => setReason(r)}
              className={cn('flex w-full items-center gap-3 border-b border-border/60 px-4 py-2.5 text-left text-sm transition-colors last:border-b-0 active:bg-muted hover:bg-muted focus-visible:bg-muted focus-visible:outline-none', reason === r ? 'font-medium text-primary' : 'text-foreground/80')}
            >
              <span className={cn('grid size-4 shrink-0 place-items-center rounded-full border transition-colors', reason === r ? 'border-primary' : 'border-muted-foreground/40')}>
                {reason === r ? <span className="size-2 rounded-full bg-primary" /> : null}
              </span>
              {r}
            </button>
          ))}
        </div>
        <div className="px-4 pb-3">
          <label htmlFor="report-detail" className="text-xs text-muted-foreground">补充说明（选填）</label>
          <textarea
            id="report-detail"
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            maxLength={500}
            rows={2}
            placeholder="补充描述有助于更快核实处理"
            className="mt-1 w-full resize-none rounded-md border border-border bg-card px-3 py-2 text-xs leading-5 outline-none placeholder:text-muted-foreground/60 focus:border-primary/40"
          />
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-border/60 px-4 py-3">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>取消</Button>
          <Button size="sm" disabled={submitting} onClick={submit}>{submitting ? '提交中...' : '提交举报'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
