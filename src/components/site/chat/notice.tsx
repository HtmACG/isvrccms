'use client';
/**
 * 迁移页通知视图 —— 旧版 index.vue 模板 471–585 行同构：
 * 仿 B 站顶栏（返回/居中标题/全部已读）+ 通知行（互动头像/分类彩 icon/登录结构卡/缩略图/⋮删除）。
 */
import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, ChevronRight, MoreHorizontal } from 'lucide-react';
import { UserAvatar } from '@/components/user-avatar';
import { useSite } from '@/components/site-provider';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown';
import { ACTION_TEXT, INTERACTION_CATS, NOTICE_GROUPS, loginGeoRows, loginPayload } from '@/components/site/notice-groups';
import { AVATAR_WIDTHS, MEDIA_WIDTHS, thumbSrcSet } from '@/lib/thumb';
import { formatNoticeTime, noticeActorName, noticePreview, type Notice } from './shared';

const groupOf = (cat: string) => NOTICE_GROUPS.find((g) => g.cats.includes(cat)) || NOTICE_GROUPS[0];

export function noticeTargetOf(n: Notice): string | null {
  if (loginPayload(n)) return `/settings/login-notice/${n.id}`;
  return n.link || null;
}

export function ChatNoticeView(props: {
  notices: Notice[];
  catLabel: string;
  onBack: () => void;
  onReadAll: () => void;
  onOpen: (n: Notice) => void;
  onDelete: (n: Notice) => void;
}) {
  /* 后台「公告广播 → 通知头像」：系统通知/公告行左侧头像，未配置回落分类图标（与头部面板同口径） */
  const noticeAvatar = useSite()?.site.noticeAvatar || '';
  const noticeAvatarSrcSet = thumbSrcSet(noticeAvatar || undefined, AVATAR_WIDTHS);
  return (
    <>
      <header className="chat-header notice-header">
        <button type="button" className="action-btn mobile-back" title="返回" onClick={props.onBack}>
          <ArrowLeft />
        </button>
        <span className="notice-title">{props.catLabel}</span>
        <button type="button" className="read-all-btn" onClick={props.onReadAll}>全部已读</button>
      </header>
      <div className="messages-area notice-list">
        {props.notices.map((n) => {
          const login = loginPayload(n);
          const interaction = INTERACTION_CATS.has(n.category);
          const target = noticeTargetOf(n);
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
              onKeyDown={(e) => { if (target && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); props.onOpen(n); } }}
            >
              {interaction && n.actor_avatar ? (
                <span className="msg-avatar">
                  <UserAvatar user={{ avatar: n.actor_avatar, nickname: noticeActorName(n) }} size={48} />
                </span>
              ) : noticeAvatar && !login ? (
                <span className="msg-avatar">
                  <img src={noticeAvatar} srcSet={noticeAvatarSrcSet} sizes={noticeAvatarSrcSet ? '48px' : undefined} alt="" className="size-12 rounded-md object-cover" />
                </span>
              ) : (
                <div className="n-icon">
                  <g.icon />
                </div>
              )}
              <div className="n-body">
                {login ? (
                  <div className="login-card" onClick={(e) => { e.stopPropagation(); props.onOpen(n); }}>
                    <h4 className="lc-title">登录操作通知<span className="n-time lc-time">{formatNoticeTime(n.created_at)}</span></h4>
                    <p className="lc-intro">你的账号在新设备或平台登录成功，如非本人操作，请及时修改密码（密码修改成功，全平台清空登录态）</p>
                    <dl className="lc-rows">
                      <div className="lc-row"><dt>设备/平台</dt><dd>{login.device || '未知设备'}</dd></div>
                      <div className="lc-row"><dt>登录方式</dt><dd>{login.method || '密码登录'}</dd></div>
                      {loginGeoRows(login).map((row) => (
                        <div key={row.label} className="lc-row"><dt>{row.label}</dt><dd>{row.value}</dd></div>
                      ))}
                      <div className="lc-row"><dt>登录时间</dt><dd>{login.time || formatNoticeTime(n.created_at)}</dd></div>
                    </dl>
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
        {!props.notices.length ? (
          <div className="empty-state py-7">
            <img src="/brand/empty.png" alt="" />
            <p>暂无通知</p>
          </div>
        ) : null}
      </div>
    </>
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
              <h4 className="lc-title">{n.title || '登录操作通知'}</h4>
              <p className="lc-intro">你的账号在新设备或平台登录成功，如非本人操作，请及时修改密码（密码修改成功，全平台清空登录态）</p>
              <dl className="lc-rows">
                <div className="lc-row"><dt>设备/平台</dt><dd>{login.device || '未知设备'}</dd></div>
                <div className="lc-row"><dt>登录方式</dt><dd>{login.method || '密码登录'}</dd></div>
                {loginGeoRows(login).map((row) => (
                  <div key={row.label} className="lc-row"><dt>{row.label}</dt><dd>{row.value}</dd></div>
                ))}
                <div className="lc-row"><dt>登录时间</dt><dd>{login.time || formatNoticeTime(n.created_at)}</dd></div>
                {login.text ? <div className="lc-row"><dt>附言</dt><dd>{login.text}</dd></div> : null}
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