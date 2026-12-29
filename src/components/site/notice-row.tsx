'use client';
/**
 * 通知行（消息页通知区与头部消息面板共用，保证两处功能一致）：
 * 互动卡 = 触发者头像 + 分类角标 + 昵称/动作 + 摘要 + 封面缩略图 + 删除菜单；
 * 登录通知 = 结构化卡片（dense 模式压缩为摘要行 + 查看详情）；普通通知 = 标题 + 正文。
 * 基线：旧版 chat/index.vue 通知行 + ForumHeader.vue 下拉行。
 */
import * as React from 'react';
import { AtSign, Bell, Heart, Mail, Megaphone, MessageCircle, MonitorSmartphone, MoreHorizontal, Reply, Settings2, Star, UserPlus } from 'lucide-react';
import { UserAvatar } from '@/components/user-avatar';
import { useSite } from '@/components/site-provider';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown';
import { cn } from '@/lib/utils';
import { AVATAR_WIDTHS, MEDIA_WIDTHS, thumbSrcSet } from '@/lib/thumb';
import { ACTION_TEXT, INTERACTION_CATS, loginGeoRows, loginLocationSummary, loginPayload } from '@/components/site/notice-groups';

const CAT_ICON: Record<string, React.ElementType> = {
  like: Heart, favorite: Star, comment: MessageCircle, reply: Reply, follow: UserPlus,
  mention: AtSign, message: Mail, login: MonitorSmartphone, system: Bell, announcement: Megaphone,
};
const CAT_COLOR: Record<string, string> = {
  like: 'text-primary', favorite: 'text-amber-500', comment: 'text-primary', reply: 'text-primary',
  follow: 'text-emerald-500', mention: 'text-primary', message: 'text-primary', login: 'text-amber-500',
  system: 'text-muted-foreground', announcement: 'text-muted-foreground',
};

const relTime = (t: string) => {
  const diff = Date.now() - new Date(t).getTime();
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}小时前`;
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)}天前`;
  const d = new Date(t);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
};

export function NoticeRow({ n, dense = false, onOpen, onDelete }: {
  n: any;
  /** 头部面板紧凑模式：登录卡片压缩为摘要行 */
  dense?: boolean;
  onOpen: (n: any) => void;
  onDelete: (n: any) => void;
}) {
  const lp = loginPayload(n);
  const interaction = INTERACTION_CATS.has(n.category) && n.actor;
  const thumb = n.n_cover || '';
  const Icon = CAT_ICON[n.category] || Bell;
  /* 后台「公告广播 → 通知头像」配置的系统通知头像：未配置时回落分类图标 */
  const noticeAvatar = useSite()?.site.noticeAvatar || '';
  const avatarSrcSet = thumbSrcSet(noticeAvatar || undefined, AVATAR_WIDTHS);
  const thumbSrcSetAttr = thumbSrcSet(thumb || undefined, MEDIA_WIDTHS);
  return (
    <div
      className={cn('group/n relative flex gap-2.5 border-b border-border/60 pl-4 pr-8 transition-colors last:border-b-0', dense ? 'items-center py-2.5' : 'py-2.5', !n.is_read && 'bg-primary/[0.04]', (dense || n.link || lp) && 'cursor-pointer hover:bg-muted/50')}
      onClick={() => onOpen(n)}
    >
      {/* 紧凑模式去彩色图标块：互动类保留头像（身份识别），其余行以行首未读圆点提示，整行可点 */}
      {dense ? (
        interaction ? (
          <span className="shrink-0"><UserAvatar user={n.actor} size={32} /></span>
        ) : null
      ) : lp ? (
        <span className="relative grid size-10 shrink-0 place-items-center rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
          <Settings2 className="size-4.5" />
          {!n.is_read ? <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-primary ring-2 ring-card" /> : null}
        </span>
      ) : interaction ? (
        <span className="relative shrink-0">
          <UserAvatar user={n.actor} size={40} />
          <span className={cn('absolute -bottom-0.5 -right-0.5 grid size-4 place-items-center rounded-full bg-card', CAT_COLOR[n.category])}><Icon className="size-2.5" /></span>
        </span>
      ) : noticeAvatar ? (
        <span className="relative size-10 shrink-0">
          <img src={noticeAvatar} srcSet={avatarSrcSet} sizes={avatarSrcSet ? '40px' : undefined} alt="" className="size-full rounded-md object-cover" />
          {!n.is_read ? <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-primary ring-2 ring-card" /> : null}
        </span>
      ) : (
        <span className="relative grid size-10 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground">
          <Icon className="size-4.5" />
          {!n.is_read ? <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-primary ring-2 ring-card" /> : null}
        </span>
      )}
      <div className="min-w-0 flex-1">
        {lp && !dense ? (
          <div className="rounded-md border border-border bg-card p-2.5 shadow-xs">
            <p className="flex items-center gap-1.5 text-[12px] font-semibold"><span className="min-w-0 flex-1 truncate">登录操作通知</span><span className="stat-num shrink-0 text-[10px] font-normal text-muted-foreground">{relTime(n.created_at)}</span></p>
            <p className="mt-0.5 text-[10px] leading-4 text-muted-foreground">你的账号在新设备或平台登录成功，如非本人操作，请及时修改密码（密码修改成功，全平台清空登录态）</p>
            <dl className="mt-1.5 space-y-0.5 text-[11px]">
              <div className="flex gap-2"><dt className="w-16 shrink-0 text-muted-foreground">设备/平台</dt><dd className="truncate">{lp.device}</dd></div>
              <div className="flex gap-2"><dt className="w-16 shrink-0 text-muted-foreground">登录方式</dt><dd className="truncate">{lp.method}</dd></div>
              {loginGeoRows(lp).map((row) => (
                <div key={row.label} className="flex gap-2"><dt className="w-16 shrink-0 text-muted-foreground">{row.label}</dt><dd className="truncate">{row.value}</dd></div>
              ))}
              <div className="flex gap-2"><dt className="w-16 shrink-0 text-muted-foreground">登录时间</dt><dd className="truncate">{lp.time}</dd></div>
            </dl>
            <p className="mt-1.5 text-[11px] text-primary">查看详情 →</p>
          </div>
        ) : (
          <>
            <p className={cn('flex items-center gap-1.5 leading-5', dense ? 'text-[12px]' : 'text-[13px]')}>
              <span className={cn('min-w-0 flex-1 truncate', dense && !n.is_read && 'font-medium')}>
                {lp ? '登录操作通知' : interaction ? (
                  <><b className="font-medium">{n.actor?.nickname}</b> <span className="text-muted-foreground">{ACTION_TEXT[n.category] || n.title || '与你互动'}</span></>
                ) : (
                  <>{n.title ? <b className="mr-1 font-medium">{n.title}</b> : null}{n.content}</>
                )}
              </span>
              <span className="stat-num shrink-0 text-[10px] text-muted-foreground">{relTime(n.created_at)}</span>
              {!dense && interaction && !n.is_read ? <span className="size-1.5 shrink-0 rounded-full bg-primary" /> : null}
            </p>
            {lp ? (
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{loginLocationSummary(lp)}</p>
            ) : n.preview && !(n.category === 'like' && thumb) ? (
              <p className={cn('mt-0.5 truncate text-[11px] text-muted-foreground', !dense && 'rounded-md bg-muted/60 px-2 py-1')}>{n.preview}</p>
            ) : null}
          </>
        )}
      </div>
      {interaction && thumb ? <img src={thumb} srcSet={thumbSrcSetAttr} sizes={thumbSrcSetAttr ? (dense ? '40px' : '48px') : undefined} alt="" className={cn('shrink-0 rounded-md object-cover', dense ? 'size-10' : 'size-12')} /> : null}
      {/* 删除菜单全分类可用：紧凑行随内容垂直居中、常规行顶对齐首行，触屏常显 */}
      <DropdownMenu>
        <DropdownMenuTrigger
          className={cn('absolute right-1.5 rounded-md p-1 text-muted-foreground opacity-0 pointer-events-none transition-opacity hover:bg-muted group-hover/n:opacity-100 group-hover/n:pointer-events-auto data-[state=open]:opacity-100 data-[state=open]:pointer-events-auto max-md:opacity-100 max-md:pointer-events-auto', dense ? 'top-1/2 -translate-y-1/2' : 'top-1.5')}
          aria-label="更多"
          onClick={(e) => e.stopPropagation()}
        >
          <MoreHorizontal className="size-3.5" />
        </DropdownMenuTrigger>
        {/* portal 事件会沿 React 组件树冒泡到行根 onClick（打开通知）：菜单层必须截断，否则删除会误触发跳转并关闭面板 */}
        <DropdownMenuContent align="end" className="min-w-24" onClick={(e) => e.stopPropagation()}>
          <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => onDelete(n)}>删除</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}