'use client';
/**
 * 迁移页通知视图 —— 旧版 index.vue 模板 471–585 行同构：
 * 仿 B 站顶栏（返回/居中标题/全部已读）+ 通知行（互动头像/分类彩 icon/登录结构卡/缩略图/⋮删除）。
 */
import * as React from 'react';
import Link from 'next/link';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { NoticePage } from '@/components/use-message-unread';
import { api } from '@/lib/client';
import { ArrowLeft, ChevronRight, MoreHorizontal } from 'lucide-react';
import { UserAvatar } from '@/components/user-avatar';
import { useSite } from '@/components/site-provider';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown';
import { ACTION_TEXT, INTERACTION_CATS, NOTICE_GROUPS, loginDetailRows, loginPayload } from '@/components/site/notice-groups';
import { AVATAR_WIDTHS, MEDIA_WIDTHS, thumbSrcSet } from '@/lib/thumb';
import { formatNoticeTime, noticeActorName, noticePreview, type Notice } from './shared';

const groupOf = (cat: string) => NOTICE_GROUPS.find((g) => g.cats.includes(cat)) || NOTICE_GROUPS[0];

export function noticeTargetOf(n: Notice): string | null {
  if (loginPayload(n)) return `/settings/login-notice/${n.id}`;
  return n.link || null;
}

export function ChatNoticeView(props: {
  userId: number;
  group: typeof NOTICE_GROUPS[number];
  hidden: boolean;
  readDisabled: boolean;
  onBack: () => void;
  onReadAll: () => void;
  onOpen: (n: Notice) => void;
  onDelete: (n: Notice) => void;
}) {
  const { group, userId } = props;
  const list = React.useRef<HTMLDivElement>(null);
  const end = React.useRef<HTMLDivElement>(null);
  const feed = useInfiniteQuery({
    queryKey: ['notice-feed', userId, group.key],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams({ limit: '50' });
      if (group.cats.length) params.set('categories', group.cats.join(','));
      if (pageParam) params.set('before', pageParam);
      return api<NoticePage>('/notifications?' + params, { signal });
    },
    getNextPageParam: page => page.next,
    gcTime: 0,
  });
  const notices = feed.data?.pages.flatMap(page => page.items) ?? [];
  const { hasNextPage, isFetching, isError, fetchNextPage } = feed;
  React.useEffect(() => {
    if (props.hidden || !hasNextPage || isFetching || isError || !end.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void fetchNextPage({ cancelRefetch: false });
    }, { root: list.current, rootMargin: '0px 0px 160px' });
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [props.hidden, hasNextPage, isFetching, isError, fetchNextPage]);
  /* 后台「公告广播 → 通知头像」：系统通知/公告行左侧头像，未配置回落分类图标（与头部面板同口径） */
  const noticeAvatar = useSite()?.site.noticeAvatar || '';
  const noticeAvatarSrcSet = thumbSrcSet(noticeAvatar || undefined, AVATAR_WIDTHS);
  return (
    <div className="notice-view" hidden={props.hidden}>
      <header className="chat-header notice-header">
        <button type="button" className="action-btn mobile-back" title="返回" onClick={props.onBack}>
          <ArrowLeft />
        </button>
        <span className="notice-title">{group.label}</span>
        <button type="button" className="read-all-btn" disabled={props.readDisabled} onClick={props.onReadAll}>全部已读</button>
      </header>
      <div className="messages-area notice-list" ref={list} aria-busy={isFetching}>
        {notices.map((n) => {
          const login = loginPayload(n);
          const interaction = INTERACTION_CATS.has(n.category);
          const target = noticeTargetOf(n) || !n.is_read;
          const g = groupOf(n.category);
          const thumb = interaction ? n.n_cover || null : null;
          const preview = noticePreview(n);
          const showPreview = !!preview && !(n.category === 'like' && thumb);
          const thumbSrcSetAttr = thumbSrcSet(thumb || undefined, MEDIA_WIDTHS);
          return (
            <div
              key={n.id}
              className={[
                'notice-item',
                !n.is_read ? 'unread' : '',
                login ? 'is-login-card' : '',
                interaction ? 'is-interaction' : '',
                target ? 'is-clickable' : '',
              ].filter(Boolean).join(' ')}
              role={target ? 'button' : undefined}
              tabIndex={target ? 0 : undefined}
              onClick={() => props.onOpen(n)}
              onKeyDown={(e) => { if (e.target === e.currentTarget && target && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); props.onOpen(n); } }}
            >
              {interaction && n.actor?.avatar ? (
                <span className="msg-avatar">
                  <UserAvatar user={{ avatar: n.actor.avatar, nickname: noticeActorName(n) }} size={36} />
                </span>
              ) : noticeAvatar && !login ? (
                <span className="msg-avatar">
                  <img src={noticeAvatar} srcSet={noticeAvatarSrcSet} sizes={noticeAvatarSrcSet ? '36px' : undefined} alt="" className="size-9 rounded-md object-cover" />
                </span>
              ) : (
                <div className="n-icon">
                  <g.icon />
                </div>
              )}
              <div className="n-body">
                {login ? (
                  <div className="login-card">
                    <h4 className="lc-title">登录操作通知<span className="n-time lc-time">{formatNoticeTime(n.created_at)}</span></h4>
                    <p className="lc-intro">{[login.device, login.method, login.time].filter(Boolean).join(' · ')}</p>
                    <div className="lc-more">
                      <span>查看详情</span>
                      <ChevronRight />
                    </div>
                  </div>
                ) : interaction ? (
                  <>
                    <div className="n-line">
                      <div className="n-text">
                        <b className="n-name">{noticeActorName(n)}</b>
                        <span className="n-action">{ACTION_TEXT[n.category] || '与你互动'}</span>
                      </div>
                      <span className="n-time">{formatNoticeTime(n.created_at)}</span>
                    </div>
                    {showPreview ? <div className="n-quote">{preview}</div> : null}
                  </>
                ) : (
                  <>
                    <div className="n-line">
                      <p className="n-content">{n.title ? <b className="n-name">{n.title} </b> : null}{n.content}</p>
                      <span className="n-time">{formatNoticeTime(n.created_at)}</span>
                    </div>
                  </>
                )}
              </div>
              {interaction && thumb ? (
                <img className="n-thumb" src={thumb} srcSet={thumbSrcSetAttr} sizes={thumbSrcSetAttr ? '48px' : undefined} alt="" onClick={(e) => { e.stopPropagation(); props.onOpen(n); }} />
              ) : null}
              <span className="n-more-wrap">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button type="button" className="n-more" aria-label="更多" onClick={(e) => e.stopPropagation()}>
                      <MoreHorizontal />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="conv-menu-popper" align="end" onClick={(e) => e.stopPropagation()}>
                    <DropdownMenuItem data-danger onSelect={() => props.onDelete(n)}>删除</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </span>
            </div>
          );
        })}
        {isError ? (
          <button type="button" className="notice-retry" onClick={() => {
            if (feed.isFetchNextPageError) void fetchNextPage();
            else void feed.refetch();
          }}>加载失败，点击重试</button>
        ) : isFetching ? (
          <div className="notice-loading" role="status" aria-label="正在加载通知" />
        ) : hasNextPage ? <div ref={end} className="shrink-0 h-px" /> : !notices.length ? (
          <div className="empty-state py-7">
            <img src="/brand/empty.png" alt="" />
            <p>暂无通知</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** 登录提醒详情 —— 就地展开（消息严禁新开页面）：字段与旧详情页同口径（设备/方式/地区/IP/时间/附言） */
export function ChatLoginDetail({ n, onBack }: { n: Notice; onBack: () => void }) {
  const login = loginPayload(n) || ({} as NonNullable<ReturnType<typeof loginPayload>>);
  return (
    <>
      <header className="chat-header notice-header">
        <button type="button" className="action-btn" title="返回" onClick={onBack}>
          <ArrowLeft />
        </button>
        <span className="notice-title">登录操作通知</span>
        <span className="read-all-btn" aria-hidden="true" />
      </header>
      <div className="messages-area notice-list">
        <div className="notice-item is-login-card">
          <div className="n-body">
            <div className="login-card">
              <dl className="lc-rows">
                {loginDetailRows(login, n.created_at).map(row => (
                  <div key={row.label} className="lc-row"><dt>{row.label}</dt><dd>{row.value}</dd></div>
                ))}
                {login.text && !login.text.startsWith('如非本人操作') && <div className="lc-row"><dt>附言</dt><dd>{login.text}</dd></div>}
              </dl>
              <Link className="lc-more" href="/settings">
                <span>如非本人操作，去修改密码</span>
                <ChevronRight />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}