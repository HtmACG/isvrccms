'use client';
/**
 * 创作者中心首页 —— 排版参考 B 站创作中心：
 * 欢迎横幅（头像+问候+陪伴天数）→ 左栏（粉丝主视觉+投稿入口 / 稿件管理页签 / 数据中心 / 近期评论）
 * + 右栏（创作权益 / 创作学院 / 平台通知）。全部走站点令牌与框架组件，数据仅用 /api/creator 只读返回。
 * 质感口径（克制工业风，反 AI 廉价感）：单色为主、仅认证/未读用主色；状态为语义色纯文本、类型为图标+灰字，
 * 不铺软色 chip/彩色瓷贴/进度条等模板装饰；身份徽章全页仅横幅一枚（UserBadges 全站只出最高优先级一枚）；
 * 稿件为间距卡片、评论为气泡、数据为发丝线网格，靠字阶与留白建立层级。
 */
import { contentHref } from '@/lib/content-path';
import { CommentCount } from '@/components/comment-count';
import * as React from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, BookOpen, ChevronRight, Eye, FileText, Heart, Image as ImageIcon, Megaphone, MessageCircle, PenLine, Settings2, Trash2, Users, Video } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/auth-provider';
import { useLoginDialog } from '@/components/site/login-dialog';
import { useMessageDialog } from '@/components/site/message-dialog';
import { StickySide } from '@/components/site/sticky-side';
import { UserBadges } from '@/components/user-badges';
import { UserAvatar } from '@/components/user-avatar';
import { Button } from '@/components/ui/button';
import { replaceFilters, useListNavigation, useListScroll } from '@/components/use-list-navigation';
import { api, ApiError } from '@/lib/client';
import type { Content } from '@/lib/types';
import { cn, formatCount, formatDateTime, timeAgo } from '@/lib/utils';
import { EmptyState, ListRetry } from '@/components/empty-state';
import { CreatorListSkeleton } from '@/components/skeletons';
import { ListPagination } from '@/components/list-pagination';
import { editHref, ManuscriptCover, manuscriptTypes } from '@/components/manuscript';

const pageSize = 12;
const statusMeta: Record<string, { label: string; chip: string }> = {
  published: { label: '已发布', chip: 'text-emerald-600 dark:text-emerald-400' },
  pending: { label: '审核中', chip: 'text-amber-600 dark:text-amber-400' },
  rejected: { label: '未通过', chip: 'text-rose-600 dark:text-rose-400' },
  scheduled: { label: '已定时', chip: 'text-primary' },
  draft: { label: '草稿', chip: 'text-muted-foreground' },
  offline: { label: '已下架', chip: 'text-muted-foreground' },
};
function greeting() {
  const h = new Date().getHours();
  if (h >= 5 && h < 11) return '早上好';
  if (h >= 11 && h < 13) return '中午好';
  if (h >= 13 && h < 18) return '下午好';
  if (h >= 18 && h < 23) return '晚上好';
  return '夜深了';
}

function CardTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="text-sm font-semibold">{children}</h2>;
}

export default function CreatorPage() {
  return <React.Suspense fallback={<div className="page-wrap py-4" aria-busy="true" />}><CreatorContent /></React.Suspense>;
}

function CreatorContent() {
  const cache = useQueryClient();
  const manager = React.useRef<HTMLDivElement>(null);
  const [deleting, setDeleting] = React.useState(false);
  const { user, loading } = useAuth();
  const { openLogin } = useLoginDialog();
  const { open: openMessage } = useMessageDialog();
  const { params, page } = useListNavigation();
  const status = params.get('status');
  const tab = status && Object.hasOwn(statusMeta, status) ? status : 'all';
  const q = useQuery({
    queryKey: ['creator', user?.id, tab, page],
    queryFn: ({ signal }) => api<{ total: number; stats: any; contents: Content[]; profile: any; recentComments: any[]; notices: any[]; recentFans: any[] }>('/creator?status=' + tab + '&page=' + page, { signal }),
    enabled: Boolean(user),
    staleTime: 0,
  });
  useListScroll(!!q.data);
  // 需登录页面：未登录直接唤起登录弹窗（每次进入只弹一次，关闭后不立即重弹）
  const askedLogin = React.useRef(false);
  React.useEffect(() => {
    if (loading) return;
    if (user) { askedLogin.current = false; return; }
    if (askedLogin.current) return;
    askedLogin.current = true;
    openLogin('/content');
  }, [loading, openLogin, user]);
  const stats = q.data?.stats || {};
  const profile = q.data?.profile || {};
  const fans = q.data?.recentFans || [];
  const list = q.data?.contents ?? [];
  const pages = Math.max(1, Math.ceil((q.data?.total ?? 0) / pageSize));
  const changePage = React.useCallback((next: number) => {
    replaceFilters({ page: next });
    manager.current?.scrollIntoView({ block: 'start' });
  }, []);
  // 根据服务端当前分类的实际总数回退，兼顾末页删除和其他窗口的修改。
  React.useEffect(() => {
    if (q.isSuccess && !q.isFetching && page > pages) changePage(pages);
  }, [q.isSuccess, q.isFetching, page, pages, changePage]);
  const remove = async (item: Content) => {
    if (deleting || !confirm('确定删除这篇内容吗？')) return;
    setDeleting(true);
    try {
      await api(`/contents/${item.id}`, { method: 'DELETE', headers: { 'X-Content-Revision': String(item.revision) } });
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['creator', user?.id] }),
        cache.invalidateQueries({ queryKey: ['me-list', 'drafts', user?.id] }),
      ]);
      toast.success('已删除');
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) await q.refetch();
      toast.error((e as Error).message);
    } finally { setDeleting(false); }
  };
  if (q.isError) return <div className="page-wrap py-4"><ListRetry retry={() => void q.refetch()} /></div>;
  const commentHref = (c: any) => c.c_type === 'article' ? `/article/${c.c_slug}` : c.c_type === 'work' ? `/work/${c.content_id}` : c.c_type === 'video' ? `/video/${c.content_id}` : `/detail/${c.content_id}`;
  const tabs: [string, string, number | undefined][] = [
    ['all', '全部稿件', stats.total], ['published', '已发布', stats.published], ['pending', '审核中', stats.pending], ['rejected', '未通过', stats.rejected], ['draft', '草稿箱', stats.draft], ['scheduled','已定时',stats.scheduled], ['offline','下架',stats.offline],
  ];
  const publishEntries: [string, string, typeof FileText][] = [
    ['发帖子', '/publish/post', FileText],
    ['发图文', '/work-publish', ImageIcon],
    ['发视频', '/publish/video', Video],
    ['写文章', '/article-publish', PenLine],
  ];
  const academy: [string, string, typeof FileText][] = [
    ['发布第一篇图文', '/work-publish', ImageIcon],
    ['上传视频作品', '/publish/video', Video],
    ['长文写作与排版', '/article-publish', PenLine],
    ['社区规范与常见问题', '/faq', BookOpen],
  ];
  const followers = Number(stats.followers || 0);
  return (
    <div className="page-wrap py-4">
      {/* 欢迎横幅：素底 + 问候内联单枚身份徽章 + 陪伴天数，桌面中部水印字 */}
      <div className="card-surface relative overflow-hidden px-4 py-4">
        <div className="relative flex flex-wrap items-center gap-3">
          <UserAvatar user={{ avatar: profile.avatar || user?.avatar || null, nickname: profile.nickname || user?.nickname }} size={48} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-[16px] font-semibold">{greeting()}，{profile.nickname || user?.nickname || '创作者'}</span>
              <UserBadges user={{ role: profile.role || user?.role, certified: Boolean(profile.certified) }} />
            </div>
            {profile.days != null && <div className="mt-1 text-xs text-muted-foreground">创作中心与你相伴的第 <b className="stat-num font-semibold text-foreground">{profile.days}</b> 天</div>}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Button asChild variant="secondary" size="sm" className="relative max-md:after:absolute max-md:after:-inset-y-1.5 max-md:after:inset-x-0"><Link href="/mine">我的主页</Link></Button>
          </div>
        </div>
        <span aria-hidden className="pointer-events-none absolute left-[38%] top-1/2 hidden -translate-y-1/2 select-none text-[48px] font-black leading-none tracking-[0.18em] text-muted-foreground/8 md:block">CREATE</span>
      </div>

      <div className="mt-3 grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_300px]">
        {/* 左栏 */}
        <div className="min-w-0 space-y-3">
          {/* 粉丝信息和投稿入口按可用宽度换行 */}
          <div className="card-surface flex flex-wrap items-center gap-y-2 px-4 py-3">
            <div className="pr-3 md:pr-4">
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Users className="size-3.5" />粉丝数</span>
              <div className="mt-0.5 flex items-end gap-2">
                <b className="stat-num block text-[26px] font-semibold leading-7 md:text-[28px] md:leading-8">{formatCount(followers)}</b>
                {fans.filter((f) => f.avatar).length ? (
                  <span className="mb-0.5 flex -space-x-1.5">
                    {fans.filter((f) => f.avatar).map((f, i) => <span key={i} title={f.nickname} className="inline-flex rounded-full ring-2 ring-card"><UserAvatar user={{ avatar: f.avatar, nickname: f.nickname }} size={20} /></span>)}
                  </span>
                ) : null}
              </div>
            </div>
            <div className="grid min-w-0 flex-[1_1_196px] grid-cols-4 gap-1 md:pl-4">
              {publishEntries.map(([label, href, Icon]) => (
                <Link key={label} href={href} className="group flex flex-col items-center gap-1 whitespace-nowrap rounded-md px-1 py-1.5 transition-colors hover:bg-muted/50 active:bg-muted/70">
                  <span className="grid size-8 place-items-center rounded-md bg-muted text-secondary-foreground transition-colors group-hover:bg-accent group-hover:text-accent-foreground md:size-9"><Icon className="size-4" /></span>
                  <span className="text-xs font-medium text-secondary-foreground transition-colors group-hover:text-accent-foreground">{label}</span>
                </Link>
              ))}
            </div>
          </div>

          {/* 稿件管理：页签 + 间距卡片列表 */}
          <div ref={manager} className="card-surface scroll-mt-16 overflow-hidden [&_.list-pagination]:flex-wrap">
            <div className="flex items-center justify-between px-4 pt-3">
              <CardTitle>稿件管理</CardTitle>
              <span className="stat-num text-xs text-muted-foreground">共 {formatCount(Number(stats.total || 0))} 篇</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-5 px-4 max-md:gap-x-3 max-md:px-3" role="tablist">
              {tabs.map(([key, label, count]) => (
                <button key={key} role="tab" aria-selected={tab === key} onClick={() => { replaceFilters({ page: 1, status: key === 'all' ? null : key }); }} className={cn('tab-item inline-flex min-h-11 items-center text-sm max-md:py-1 max-md:text-[13px] [&::after]:bottom-0', tab === key && 'tab-item-active')}>
                  {label}{count != null ? <span className="stat-num ml-1 text-xs font-normal text-muted-foreground">{formatCount(Number(count))}</span> : null}
                </button>
              ))}
            </div>
            {q.isLoading || page > pages ? (
              <CreatorListSkeleton />
            ) : list.length ? (
              <div className="divide-y divide-border px-4 py-1 max-md:px-3">
                {list.map((item) => {
                  const st = statusMeta[item.status] || { label: item.status, chip: 'text-muted-foreground' };
                  const { label, Icon } = manuscriptTypes[item.type] ?? manuscriptTypes.post;
                  const draft = item.status === 'draft';
                  const rejected = item.status === 'rejected';
                  const href = draft || rejected ? editHref(item) : contentHref(item);
                  const metrics = item.status === 'published' || (!draft && Boolean(item.view_count || item.like_count || item.comment_count));
                  return (
                    <div key={item.id} className="creator-row grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 py-2 md:grid-cols-[minmax(0,1fr)_auto_auto] md:gap-x-4 md:py-3">
                      <Link href={href} className="group col-start-1 col-end-3 row-start-1 flex min-h-11 min-w-0 items-start gap-3 md:col-end-2 md:items-center">
                        <ManuscriptCover item={item} />
                        <div className="min-w-0 flex-1">
                          <div className="line-clamp-2 wrap-anywhere text-sm font-medium leading-5 group-hover:text-primary-ink">{item.title?.trim() || (draft ? '未命名草稿' : '未命名')}</div>
                          {rejected && item.review_reason && <p className="mt-1 wrap-anywhere text-xs leading-5 text-secondary-foreground">{item.review_reason}</p>}
                          <div className={cn('mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground',
                            !metrics && !rejected && 'max-md:mt-0 max-md:min-h-11 max-md:content-center', !metrics && !rejected && (item.status === 'offline' ? 'max-md:pr-12' : 'max-md:pr-[92px]'))}>
                            <span className="inline-flex items-center gap-1"><Icon className="size-3.5" />{label}</span>
                            <span className={st.chip}>{st.label}</span>
                            <span className="stat-num">{item.scheduled_at ? (item.status === 'pending' ? '计划 ' : '') + formatDateTime(item.scheduled_at) : timeAgo(item.status === 'published' ? item.published_at || item.created_at : item.updated_at)}</span>
                          </div>
                        </div>
                      </Link>
                      {metrics && (
                        <div className="stat-num flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground max-[380px]:gap-x-1.5">
                          <span className="inline-flex items-center gap-1 md:w-14"><Eye className="size-3.5" />{formatCount(item.view_count)}</span>
                          <span className="inline-flex items-center gap-1 md:w-14"><Heart className="size-3.5" />{formatCount(item.like_count)}</span>
                          <span className="inline-flex items-center gap-1 md:w-14"><MessageCircle className="size-3.5" /><CommentCount item={item} /></span>
                        </div>
                      )}
                      <div className={cn('relative col-start-2 flex items-center justify-end md:col-start-3', !metrics && !rejected && 'max-md:row-start-1 max-md:self-end')}>
                        {item.status !== 'offline' && (
                          <Button asChild variant="ghost" size="sm" className="min-w-11 px-2 text-primary-ink max-lg:h-11">
                            <Link href={editHref(item)} aria-label={rejected ? '修改重提' : '编辑'}>{rejected ? '修改重提' : <><PenLine className="md:hidden" /><span className="max-md:hidden">编辑</span></>}</Link>
                          </Button>
                        )}
                        <Button variant="ghost" size="sm" className="w-11 px-0 text-muted-foreground hover:text-rose-600 max-lg:h-11"
                          disabled={deleting} onClick={() => remove(item)} aria-label="删除"><Trash2 /></Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <EmptyState text={tab === 'all' ? '暂无内容，去发布第一篇吧' : '该状态下暂无内容'} />
            )}
            <ListPagination page={page} total={pages} onChange={changePage} />
          </div>

          {/* 数据中心：色 icon 瓷贴 + 累计四宫格 */}
          <div className="card-surface px-4 py-4">
            <div className="flex items-center justify-between">
              <CardTitle>数据中心</CardTitle>
              <span className="text-xs text-muted-foreground">累计数据</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 overflow-hidden rounded-lg bg-muted/50 md:grid-cols-4">
              {([
                ['总浏览', stats.views, Eye], ['总喜欢', stats.likes, Heart], ['总评论', stats.comments, MessageCircle], ['总内容', stats.total, FileText],
              ] as [string, unknown, typeof FileText][]).map(([label, value, Icon]) => (
                <div key={label} className="bg-card px-4 py-3">
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Icon className="size-3.5" />{label}</span>
                  <b className="stat-num mt-1 block text-[22px] font-semibold leading-7">{formatCount(Number(value || 0))}</b>
                </div>
              ))}
            </div>
          </div>

          {/* 近期评论：气泡式 */}
          <div className="card-surface overflow-hidden">
            <div className="flex items-center justify-between px-4 pb-2 pt-3">
              <CardTitle>近期评论</CardTitle>
              <span className="text-xs text-muted-foreground">来自你的稿件</span>
            </div>
            {q.isLoading || page > pages ? (
              <CreatorListSkeleton />
            ) : (q.data?.recentComments || []).length ? (
              <div className="space-y-2 px-4 pb-3">
                {(q.data?.recentComments || []).map((c) => (
                  <Link key={c.id} href={commentHref(c)} className="flex touch-manipulation items-start gap-2.5 rounded-lg bg-muted/40 px-3 py-2.5 transition-colors active:bg-muted/40 max-md:py-3">
                    <UserAvatar user={{ avatar: c.avatar, nickname: c.nickname }} size={28} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="truncate font-medium">{c.nickname}</span>
                        <span className="stat-num shrink-0 text-xs text-muted-foreground">{timeAgo(c.created_at)}</span>
                        {/* chip 默认 inline-flex 不产生省略号，inline-block 让 truncate 正常截断出「…」 */}
                        <span className="chip ml-auto inline-block max-w-[45%] shrink-0 truncate max-md:px-2 max-md:py-1" title={c.c_title}>{c.c_title || '未命名'}</span>
                      </div>
                      <p className="mt-1 truncate rounded-md bg-muted/50 px-2.5 py-1.5 text-xs text-muted-foreground">{c.content}</p>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <EmptyState text="暂无评论，发布内容后与读者互动吧" />
            )}
          </div>
        </div>

        {/* 右栏 */}
        <StickySide className="grid items-start gap-3 sm:grid-cols-2 lg:sticky lg:grid-cols-1">
          <div className="card-surface px-4 py-3">
            <CardTitle>创作权益</CardTitle>
            <div className="mt-2.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">创作者认证</span>
                {profile.certified
                  ? <span className="inline-flex items-center gap-1 rounded bg-accent px-1.5 py-[3px] text-[10px] leading-none text-primary-ink"><BadgeCheck className="size-3" />已认证</span>
                  : <span className="rounded bg-muted px-1.5 py-[3px] text-[10px] leading-none text-muted-foreground">未认证</span>}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">粉丝数</span>
                <b className="stat-num font-semibold">{formatCount(followers)}</b>
              </div>
            </div>
            <Button asChild variant="outline" size="sm" className="mt-3 h-7 w-full text-xs max-md:h-11"><Link href="/mine">查看我的主页</Link></Button>
          </div>

          <div className="card-surface px-4 py-3">
            <CardTitle>创作学院</CardTitle>
            <div className="mt-1.5 divide-y divide-border/60">
              {academy.map(([label, href, Icon]) => (
                <Link key={label} href={href} className="group flex touch-manipulation items-center gap-2 py-2 text-xs text-muted-foreground transition-colors hover:text-primary-ink active:bg-muted/40 max-md:py-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded bg-muted text-muted-foreground"><Icon className="size-3" /></span>
                  <span className="truncate">{label}</span>
                  <ChevronRight className="ml-auto size-3.5 shrink-0 opacity-60 group-hover:opacity-100" />
                </Link>
              ))}
            </div>
          </div>

          <div className="card-surface px-4 py-3 sm:col-span-2 lg:col-span-1">
            <div className="flex items-center justify-between">
              <CardTitle>平台通知</CardTitle>
              <button className="touch-manipulation text-xs text-muted-foreground transition-colors hover:text-primary-ink max-md:inline-flex max-md:min-h-[44px] max-md:items-center max-md:px-2" onClick={() => openMessage({ tab: 'notice', cat: 'announcement' })}>查看更多</button>
            </div>
            {(q.data?.notices || []).length ? (
              <div className="mt-1.5 divide-y divide-border/60">
                {(q.data?.notices || []).map((n) => (
                  <button key={n.id} className="group flex w-full touch-manipulation items-center gap-2 py-2 text-left active:bg-muted/40 max-md:py-3" onClick={() => openMessage({ tab: 'notice', cat: n.category === 'announcement' ? 'announcement' : 'system' })}>
                    <span className="grid size-6 shrink-0 place-items-center rounded bg-muted text-muted-foreground">{n.category === 'announcement' ? <Megaphone className="size-3" /> : <Settings2 className="size-3" />}</span>
                    <span className={cn('min-w-0 flex-1 truncate text-xs group-hover:text-primary-ink', !n.is_read && 'font-medium')}>{n.title}</span>
                    {!n.is_read ? <span className="size-1.5 shrink-0 rounded-full bg-primary" /> : null}
                    <span className="stat-num shrink-0 text-xs text-muted-foreground">{timeAgo(n.created_at)}</span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="py-3 text-center text-xs text-muted-foreground">暂无平台通知</p>
            )}
          </div>
        </StickySide>
      </div>
    </div>
  );
}