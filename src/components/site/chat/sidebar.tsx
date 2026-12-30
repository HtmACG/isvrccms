'use client';
/**
 * 迁移页侧栏 —— 旧版 index.vue 模板 1–195 行同构：
 * 用户卡 / 搜索 / 排序 / 私信-通知 Tab / 手机宫格通知入口 / 会话左滑列表 / 通知分类。
 * 左滑阈值、抑制点击、滚动收起等交互常量与旧版一致。
 */
import * as React from 'react';
import { Bell, BellOff, ChevronDown, Pin, PinOff, Search, Trash2, Wifi } from 'lucide-react';
import { UserAvatar } from '@/components/user-avatar';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown';
import { Skeleton } from '@/components/ui/skeleton';
import { NOTICE_GROUPS } from '@/components/site/notice-groups';
import { SWIPE_ACTION_WIDTH, convPreview, formatRelativeTime, getConvId, isOnline, peerName, type Conv } from './shared';

const SORT_LABELS: Record<string, string> = { time: '按时间排序', name: '按名称排序' };

export function ChatSidebar(props: {
  user: any;
  tab: 'chat' | 'notice';
  onSwitchTab: (t: 'chat' | 'notice') => void;
  keyword: string;
  onKeyword: (v: string) => void;
  sortBy: 'time' | 'name';
  onSort: (v: 'time' | 'name') => void;
  convs: Conv[];
  loading: boolean;
  retry?: () => void;
  currentId: number | string | null;
  onSelect: (c: Conv) => void;
  isMuted: (c: Conv) => boolean;
  isPinned: (c: Conv) => boolean;
  onToggleMute: (c: Conv) => void;
  onTogglePin: (c: Conv) => void;
  onDeleteConv: (c: Conv) => void;
  noticeCat: string;
  onSelectCat: (key: string) => void;
  catUnread: (key: string) => number;
}) {
  const { user, tab, convs, loading, currentId } = props;
  // ===== 左滑（旧版 onSwipeStart/Move/End 同逻辑）=====
  const [swipe, setSwipe] = React.useState<Record<string, number>>({});
  const touch = React.useRef<{ id: string; x: number; y: number; base: number; horizontal: boolean | null } | null>(null);
  const suppressClick = React.useRef(0);
  const closeOtherSwipe = (id: string) => setSwipe((s) => {
    const next: Record<string, number> = {};
    for (const k of Object.keys(s)) if (k !== id && s[k]) next[k] = 0;
    return { ...next, [id]: s[id] ?? 0 };
  });
  const onSwipeStart = (e: React.TouchEvent, c: Conv) => {
    const id = String(getConvId(c));
    const t = e.touches[0];
    touch.current = { id, x: t.clientX, y: t.clientY, base: swipe[id] || 0, horizontal: null };
    closeOtherSwipe(id);
  };
  const onSwipeMove = (e: React.TouchEvent, c: Conv) => {
    const st = touch.current;
    if (!st || st.id !== String(getConvId(c))) return;
    const t = e.touches[0];
    const dx = t.clientX - st.x;
    const dy = t.clientY - st.y;
    if (st.horizontal === null) st.horizontal = Math.abs(dx) > Math.abs(dy);
    if (!st.horizontal) return;
    const x = Math.max(-SWIPE_ACTION_WIDTH, Math.min(0, st.base + dx));
    setSwipe((s) => ({ ...s, [st.id]: x }));
  };
  const onSwipeEnd = (c: Conv) => {
    const st = touch.current;
    touch.current = null;
    if (!st || st.horizontal !== true) return;
    const id = st.id;
    const x = swipe[id] || 0;
    const open = x < -SWIPE_ACTION_WIDTH / 2;
    setSwipe((s) => ({ ...s, [id]: open ? -SWIPE_ACTION_WIDTH : 0 }));
    if (open || x !== 0) suppressClick.current = Date.now() + 350;
  };
  const onContactClick = (c: Conv) => {
    if (Date.now() < suppressClick.current) return;
    const id = String(getConvId(c));
    if (swipe[id]) { setSwipe((s) => ({ ...s, [id]: 0 })); return; }
    props.onSelect(c);
  };
  const onListScroll = () => setSwipe({});
  React.useEffect(() => { setSwipe({}); }, [tab]);

  const mobileCats = NOTICE_GROUPS.filter((g) => g.key !== 'all');

  return (
    <aside className="sidebar">
      {user ? (
        <div className="user-profile">
          <UserAvatar user={user} size={48} />
          <div className="user-info">
            <span className="user-name">{user.nickname || '用户'}</span>
            <span className="user-email">{user.email || `@${user.username || 'user'}`}</span>
          </div>
        </div>
      ) : (
        <div className="user-profile login-prompt">
          <span className="text-[12px] text-muted-foreground">登录后查看私信与通知</span>
        </div>
      )}

      <div className="search-box">
        <Search className="search-icon" />
        <input
          className="search-input"
          value={props.keyword}
          placeholder="搜索联系人"
          onChange={(e) => props.onKeyword(e.target.value)}
        />
      </div>

      <div className="sort-row">
        <span className="sort-label">排序方式</span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="sort-trigger">
              {SORT_LABELS[props.sortBy]}
              <ChevronDown />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="conv-menu-popper" align="end" onClick={(e) => e.stopPropagation()}>
            <DropdownMenuItem onSelect={() => props.onSort('time')}>按时间排序</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => props.onSort('name')}>按名称排序</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="tab-bar">
        <button type="button" className={tab === 'chat' ? 'active' : ''} onClick={() => props.onSwitchTab('chat')}>私信</button>
        <button type="button" className={tab === 'notice' ? 'active' : ''} onClick={() => props.onSwitchTab('notice')}>通知</button>
      </div>

      {user ? (
        <div className="mb-notice-entry">
          {mobileCats.map((g) => (
            <button
              key={g.key}
              type="button"
              className={`mb-cat mb-cat-${g.key}`}
              onClick={() => props.onSelectCat(g.key)}
            >
              <span className="mb-cat-badge">
                <g.icon className="mb-cat-icon" />
                {props.catUnread(g.key) ? <em className="mb-cat-dot" /> : null}
              </span>
              <span className="mb-cat-label">{g.short}</span>
            </button>
          ))}
        </div>
      ) : null}

      {tab === 'chat' ? (
        <div className="contact-list" onScroll={onListScroll}>
          {loading && !convs.length ? (
            Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="flex items-center gap-2.5 px-2.5 py-2.5">
                <Skeleton className="size-11 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="h-3 w-40" />
                </div>
                <Skeleton className="h-3 w-8" />
              </div>
            ))
          ) : convs.map((c) => {
            const id = String(getConvId(c));
            const muted = props.isMuted(c);
            const pinned = props.isPinned(c);
            return (
              <div key={id} className="swipe-cell" style={{ transform: `translateX(${swipe[id] || 0}px)` }}>
                <div
                  className={`contact-item${String(currentId) === id ? ' active' : ''}`}
                  role="button"
                  tabIndex={0}
                  onTouchStart={(e) => onSwipeStart(e, c)}
                  onTouchMove={(e) => onSwipeMove(e, c)}
                  onTouchEnd={() => onSwipeEnd(c)}
                  onClick={() => onContactClick(c)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onContactClick(c); } }}
                >
                  <UserAvatar user={{ avatar: c.other?.avatar ?? c.peer_avatar, nickname: peerName(c) }} size={44} />
                  {isOnline(c) ? <span className="online-dot"><Wifi /></span> : null}
                  <div className="contact-info">
                    <span className="contact-name-row">
                      <span className={`contact-name${(c.unread || 0) > 0 ? ' unread' : ''}`}>{peerName(c)}</span>
                      <span className="contact-badges">
                        {c.peer_title ? <em className={`contact-title${c.peer_title === '创作者' ? ' is-creator' : ''}`}>{c.peer_title}</em> : null}
                      </span>
                    </span>
                    <span className="contact-email">{convPreview(c)}</span>
                  </div>
                  <span className="contact-flags">
                    {muted ? <BellOff className="contact-flag muted" /> : null}
                    {pinned ? <Pin className="contact-flag pinned" /> : null}
                    {(c.unread || 0) > 0 ? <span className="contact-unread stat-num">{c.unread! > 99 ? '99+' : c.unread}</span> : null}
                    <span className="contact-time">{formatRelativeTime(c.updated_at || c.last_time)}</span>
                  </span>
                </div>
                <div className="swipe-actions">
                  <button type="button" className="swipe-action sa-mute" onClick={() => props.onToggleMute(c)}>
                    {muted ? <Bell /> : <BellOff />}
                    <span>{muted ? '取消' : '免打扰'}</span>
                  </button>
                  <button type="button" className="swipe-action sa-pin" onClick={() => props.onTogglePin(c)}>
                    {pinned ? <PinOff /> : <Pin />}
                    <span>{pinned ? '取消' : '置顶'}</span>
                  </button>
                  <button type="button" className="swipe-action sa-delete" onClick={() => props.onDeleteConv(c)}>
                    <Trash2 />
                    <span>删除</span>
                  </button>
                </div>
              </div>
            );
          })}
          {props.retry ? (
            <div className="chat-load-error"><span>会话加载失败</span><button onClick={props.retry}>重新加载</button></div>
          ) : !loading && !convs.length ? (
            <div className="empty-state py-7">
              <img src="/brand/empty.png" alt="" />
              <p>{props.keyword.trim() ? '没有匹配的联系人' : '暂无联系人'}</p>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="notice-cats">
          {NOTICE_GROUPS.map((g) => (
            <button
              key={g.key}
              type="button"
              className={`cat-item${props.noticeCat === g.key ? ' active' : ''}`}
              onClick={() => props.onSelectCat(g.key)}
            >
              <div className="cat-icon">
                <g.icon />
              </div>
              <span className="cat-label">{g.label}</span>
              {props.catUnread(g.key) ? <span className="cat-badge">{props.catUnread(g.key) > 99 ? '99+' : props.catUnread(g.key)}</span> : null}
            </button>
          ))}
        </div>
      )}
    </aside>
  );
}