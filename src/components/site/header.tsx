'use client';
import { useDarkMode } from '@/components/site/use-dark-mode';
import { Switch } from '@/components/ui/switch';
import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowRight, AtSign, Bell, BellOff, CheckCheck, ChevronDown, ChevronRight, Clock3, Copy, FileText, Heart, LogOut, Mail, Megaphone, MessageCircle, MonitorSmartphone, Moon, PenLine, Reply, Search, Settings, Shield, Star, Sun, Trash2, UserPlus, UserRound, X } from 'lucide-react';
import { NOTICE_GROUPS } from '@/components/site/notice-groups';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/components/auth-provider';
import { useSite } from '@/components/site-provider';
import { useSettingsDialog } from '@/components/site/settings-dialog';
import { useMessageDialog } from '@/components/site/message-dialog';
import { useLoginDialog } from '@/components/site/login-dialog';
import { UserAvatar } from '@/components/user-avatar';
import { api, post, del } from '@/lib/client';
import { NoticeRow } from '@/components/site/notice-row';
import { CREATE_ITEMS } from '@/lib/nav';
import { DesktopNav } from '@/components/site/nav-menu';
import { isCreatorAccount } from '@/lib/roles';
import { usePages } from '@/components/use-pages';
import { usePresence } from '@/components/use-presence';
import { MobileMenu } from '@/components/site/mobile-drawer';
import { Button } from '@/components/ui/button';
import { HeaderLogoSkeleton, HeaderNavSkeleton, HeaderUserSkeleton } from '@/components/skeletons';
import { updateNoticeCache, useMessageUnread } from '@/components/use-message-unread';
import { cn, timeAgo, copyText } from '@/lib/utils';
import { useIsMobile } from '@/lib/viewport';

/* 旧版论坛头部的悬停下拉容器：hover 展开、点击切换、外点 / Esc 关闭；
   触发器与面板之间保留可悬停的桥接区 + 150ms 关闭宽限，鼠标移入面板不会消失 */
function HoverPanel({ label, trigger, width, className, children }: { label: string; trigger: React.ReactNode; width: number; className?: string; children: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const { mounted, state } = usePresence(open, 160);
  const ref = React.useRef<HTMLDivElement>(null);
  const timer = React.useRef<number | undefined>(undefined);
  const suppress = React.useRef(0);
  const enter = () => { window.clearTimeout(timer.current); setOpen(true); };
  const leave = () => {
    window.clearTimeout(timer.current);
    // 焦点仍在面板内（如 ⋮ 菜单关闭后焦点回落触发器）或菜单仍展开时不收起；
    // 菜单操作后 800ms 抑制收起：删除/已读使面板高度变化，不应把鼠标"甩出"面板而瞬间关闭；外点 / Esc 仍可关闭
    if (ref.current && document.activeElement && ref.current.contains(document.activeElement)) return;
    if (document.querySelector('[data-radix-popper-content-wrapper]')) return;
    if (Date.now() < suppress.current) return;
    timer.current = window.setTimeout(() => setOpen(false), 150);
  };
  React.useEffect(() => () => window.clearTimeout(timer.current), []);
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Element;
      // 面板内 ⋮ 菜单的 portal 视为面板自身的一部分，外点关闭不应误伤菜单操作；并记录操作抑制期
      if (ref.current?.contains(t)) return;
      if (t.closest?.('[data-radix-popper-content-wrapper]')) { suppress.current = Date.now() + 800; return; }
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    /* 面板内 ⋮ 菜单走 Radix portal（DOM 在容器外）：鼠标移入菜单时保持面板展开，
       否则 150ms 宽限后面板收起、菜单操作被打断（旧版 el-dropdown popper 同口径） */
    const onOver = (e: MouseEvent) => {
      const t = e.target as Element;
      if (ref.current?.contains(t) || t.closest?.('[data-radix-popper-content-wrapper]')) enter();
      else leave();
    };
    /* 菜单关闭后焦点回落到面板内触发器：DOM 移除不一定触发 mouseover，用 focusin 兜底保持展开 */
    const onFocus = (e: FocusEvent) => {
      const t = e.target as Element;
      if (ref.current?.contains(t) || t.closest?.('[data-radix-popper-content-wrapper]')) enter();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mouseover', onOver);
    document.addEventListener('focusin', onFocus);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); document.removeEventListener('mouseover', onOver); document.removeEventListener('focusin', onFocus); };
  }, [open]);
  return (
    <div ref={ref} className={cn('relative shrink-0', className)} onMouseEnter={enter} onMouseLeave={leave}>
      <button type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex items-center outline-none">
        {trigger}
      </button>
      {mounted ? (
        <div className="absolute right-0 top-full z-50 pt-1.5" style={{ width }}>
          <div data-state={state} className="pop-anim dropdown-shadow overflow-hidden rounded-lg border border-border bg-card">
            {children(() => setOpen(false))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* 通知分组与消息中心同源（旧版 notification-categories 口径）。
   下拉按参考图复刻为「通知中心」单面板：标题栏 + 全部已读 + 五列分类 + 列表 + 查看全部通知；
   私信不再单列 tab，入口收敛到消息页（未读仍合并进头部徽标）。 */
const NOTIFY_TABS = NOTICE_GROUPS.filter((g) => g.key !== 'message').map((g) => ({ key: g.key, label: g.short, icon: g.icon }));
const TAB_CATS: Record<string, string[]> = Object.fromEntries(NOTICE_GROUPS.map((g) => [g.key, g.cats]));

export function NotifyPanel({ close, showHeader = true, tall = false, hideFooter = false, fill = false }: { close: () => void; showHeader?: boolean; tall?: boolean; hideFooter?: boolean; fill?: boolean }) {
  const { open: openMessageDialog } = useMessageDialog();
  const qc = useQueryClient();
  const pages = usePages();
  const [tab, setTab] = React.useState('all');
  const { user } = useAuth();
  const cats = TAB_CATS[tab] || [];
  const q = useQuery({
    queryKey: ['notifications', 'panel', user?.id, tab],
    queryFn: ({ signal }) => api<{ items: any[]; unread: number; byCategory: Record<string, number> }>(
      '/notifications' + (cats.length ? '?categories=' + cats.join(',') : ''), { signal }),
    enabled: !!user,
    staleTime: 10_000,
  });
  const filtered = q.data?.items || [];
  const unread = cats.length ? cats.some(cat => q.data?.byCategory?.[cat]) : q.data?.unread;
  const markAll = async () => {
    // 旧版 readAll(catQuery) 口径：按当前分组标已读，「全部」才全量
    if (!user) return;
    try {
      await post('/notifications/read', cats.length ? { categories: cats } : {});
      updateNoticeCache(qc, user.id, { cats });
    } catch (e) { toast.error((e as Error).message); }
  };
  const openNotice = async (n: any) => {
    if (user && !n.is_read) post('/notifications/read', { id: n.id })
      .then(() => updateNoticeCache(qc, user.id, { id: n.id }))
      .catch(() => toast.error('标记已读失败'));
    close();
    // 消息严禁新开页面：就地对话框内显示该分组通知（登录详情在对话框内就地展开）
    const g = NOTICE_GROUPS.find((x) => x.cats.includes(n.category));
    openMessageDialog({ tab: 'notice', cat: g?.key || 'all' });
  };
  const deleteNotice = async (n: any) => {
    if (!user) return;
    try {
      await del(`/notifications/${n.id}`);
      updateNoticeCache(qc, user.id, { remove: n.id });
      toast.success('已删除');
    }
    catch (e) { toast.error((e as Error).message); }
  };
  return (
    <div className={cn(fill && 'flex min-h-0 flex-1 flex-col')}>
      {showHeader ? (
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <span className="text-sm font-semibold">通知中心</span>
          <button onClick={markAll} disabled={!unread} className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40">
            <CheckCheck className="size-3.5" />全部已读
          </button>
        </div>
      ) : null}
      {/* 分类宫格（参考图排布）：线条图标 + 文字，不显示未读数量；选中列加粗 + 短下划线；配色走站点主题色 */}
      <div className="flex items-stretch border-b border-border">
        {NOTIFY_TABS.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)} className={cn('relative flex min-w-0 flex-1 flex-col items-center gap-1.5 py-2.5 text-[12px] transition-colors', tab === t.key ? 'font-semibold text-primary' : 'text-muted-foreground hover:text-foreground')}>
            <t.icon className="size-[18px]" strokeWidth={1.5} />
            <span className="whitespace-nowrap leading-4">{t.label}</span>
            {tab === t.key ? <span className="absolute bottom-0 inset-x-0 mx-auto h-[2px] w-6 rounded-full bg-primary" /> : null}
          </button>
        ))}
      </div>
      <div className={cn('scroll-thin overflow-y-auto', fill ? 'min-h-0 flex-1' : tall ? 'max-h-[62vh]' : 'max-h-[380px]')}>
        {q.isPending ? <div aria-busy="true" className="h-20" /> : q.isError ? (
          <button className="w-full py-4 text-xs text-primary" onClick={() => void q.refetch()}>加载失败，点击重试</button>
        ) : filtered.length ? filtered.map((n) => (
          <NoticeRow key={n.id} n={n} dense onOpen={openNotice} onDelete={deleteNotice} />
        )) : (
          <div className="flex flex-col items-center gap-3 py-12 text-muted-foreground"><BellOff className="size-14 text-muted-foreground/35" strokeWidth={1} /><span className="text-xs">暂无新通知</span></div>
        )}
      </div>
      {hideFooter ? null : (
        <Link href={`${pages.href('chat')}?tab=notification`} onClick={close} className="flex items-center justify-center gap-1.5 border-t border-border py-2.5 text-xs text-muted-foreground transition-colors hover:text-primary">
          <ArrowRight className="size-3.5" />查看全部通知
        </Link>
      )}
    </div>
  );
}

export function Header() {
  const isMobile = useIsMobile();
  const site = useSite();
  const { user, loading: authLoading, logout } = useAuth();
  const { openSettings } = useSettingsDialog();
  const { openLogin } = useLoginDialog();
  const router = useRouter();
  const pathname = usePathname();
  const [q, setQ] = React.useState('');
  const [histOpen, setHistOpen] = React.useState(false);
  const histPresence = usePresence(histOpen, 160);
  const [history, setHistory] = React.useState<string[]>([]);
  const searchRef = React.useRef<HTMLFormElement>(null);
  React.useEffect(() => {
    try { const raw = JSON.parse(localStorage.getItem('isvrc.search.history') || '[]'); if (Array.isArray(raw)) setHistory(raw.filter((x) => typeof x === 'string').slice(0, 8)); } catch {}
    const onDown = (e: MouseEvent) => { if (searchRef.current && !searchRef.current.contains(e.target as Node)) setHistOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);
  const writeHistory = (list: string[]) => { setHistory(list); try { localStorage.setItem('isvrc.search.history', JSON.stringify(list)); } catch {} };
  const pushHistory = (term: string) => writeHistory([term, ...history.filter((x) => x !== term)].slice(0, 8));
  const [dark, toggleDark] = useDarkMode();
  /* 消息中心与私信已合并：徽标 = 通知未读 + 私信未读（与移动端底栏共用同一口径，全站去重）；
     完整列表仅在面板打开时由 MessagePanel 拉取 */
  const { total: unread } = useMessageUnread();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    if (term) pushHistory(term);
    setHistOpen(false);
    router.push(`/search${term ? `?q=${encodeURIComponent(term)}` : ''}`);
  };
  const logo = dark ? (site?.site.logoDark || site?.site.logo || site?.site.logoLight) : (site?.site.logoLight || site?.site.logo);
  // 页面管理：导航项与首页路径来自后台配置，item.href 已是「实际可访问地址」；
  // 首页项改过路径后「高亮」要跟着新的首页路径走，不能还按 / 判断
  const pages = usePages();
  const navItems = pages.nav;
  const stats = (user as any) || {};
  const copyUid = async () => {
    try { if (await copyText(String(user?.fur_id || ''))) toast.success('UID 已复制'); else toast.error('复制失败'); } catch { toast.error('复制失败'); }
  };
  /* 用户菜单行（参考值友下拉口径）：纯线条图标 + 文字 + 右箭头， hover 浅灰圆角，无彩色图标块 */
  const menuRow = 'flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm transition-colors hover:bg-muted/60';
  const menuIcon = 'size-[18px] shrink-0 text-muted-foreground';
  const menuChevron = 'size-3.5 shrink-0 text-muted-foreground/60';
  return (
    <header className={cn('sticky top-0 z-40 border-b border-border bg-card pt-[env(safe-area-inset-top)]', ['/settings', '/mine', '/chat'].includes(pathname) && 'max-md:hidden')}>
      <div className="page-wrap flex h-14 items-center gap-3 max-md:h-[52px] max-md:gap-1 min-[1100px]:gap-6">
        <MobileMenu />
        <Link href={pages.homePath} className="site-brand flex min-w-0 items-center gap-2 md:shrink-0">
          {site ? (
            <>
              {logo ? <img src={logo} alt={site?.site.name} className={cn('h-7 object-contain md:h-8', site?.site.logoMode === 'image' ? 'max-w-[128px] md:max-w-[220px]' : 'max-w-[112px] md:max-w-[140px]')} /> : <img src="/brand/small/mascot-head.webp" alt="" className="size-8 shrink-0 object-contain" />}
              {logo && site?.site.logoMode === 'image' ? null : <span className="truncate text-[16px] font-bold tracking-tight">{site?.site.name || 'IsvrcCMS'}</span>}
            </>
          ) : <HeaderLogoSkeleton />}
        </Link>
        {site ? <DesktopNav items={navItems} homePath={pages.homePath} /> : <nav className="hidden shrink-0 items-center gap-1 min-[1100px]:flex"><HeaderNavSkeleton /></nav>}
        <Link href="/search" aria-label="搜索" className="ml-auto hidden rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground md:inline-flex lg:hidden"><Search className="size-[18px]" /></Link>
        <form ref={searchRef} onSubmit={submit} className="relative ml-auto hidden w-full min-w-0 max-w-[360px] lg:block">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setHistOpen(true)} onKeyDown={(e) => { if (e.key === 'Escape') setHistOpen(false); }} placeholder="搜索内容、用户、话题" className="h-9 w-full rounded-md border border-transparent bg-muted pl-9 pr-3 text-xs outline-none focus:border-primary/40 focus:bg-card" />
          {histPresence.mounted ? (
            <div data-state={histPresence.state} className="pop-anim dropdown-shadow absolute inset-x-0 top-full z-50 mt-1.5 overflow-hidden rounded-md border border-border bg-card">
              <div className="flex items-center justify-between border-b border-border/60 px-3 py-2 text-xs text-muted-foreground">
                搜索历史
                <button type="button" onClick={() => writeHistory([])} className="inline-flex items-center gap-1 transition-colors hover:text-primary"><Trash2 className="size-3" />清空</button>
              </div>
              {history.length ? history.map((h) => (
                <div key={h} role="button" tabIndex={0} onClick={() => { setQ(h); pushHistory(h); setHistOpen(false); router.push(`/search?q=${encodeURIComponent(h)}`); }} onKeyDown={(e) => { if (e.key === 'Enter') { setQ(h); pushHistory(h); setHistOpen(false); router.push(`/search?q=${encodeURIComponent(h)}`); } }} className="group flex cursor-pointer items-center gap-2 px-3 py-2 text-xs transition-colors hover:bg-muted/60">
                  <Clock3 className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="flex-1 truncate">{h}</span>
                  <button type="button" aria-label={`删除历史 ${h}`} onClick={(e) => { e.stopPropagation(); writeHistory(history.filter((x) => x !== h)); }} className="p-1 text-muted-foreground opacity-0 transition-opacity hover:text-rose-500 group-hover:opacity-100 max-md:opacity-100"><X className="size-3" /></button>
                </div>
              )) : <div className="px-3 py-4 text-center"><img src="/brand/small/mascot-head.webp" alt="" className="mx-auto mb-1 h-8 w-auto" /><p className="text-xs text-muted-foreground">暂无搜索历史</p></div>}
            </div>
          ) : null}
        </form>
        <div className="ml-auto flex shrink-0 items-center gap-1 md:ml-0 md:gap-1.5">
          <Link href="/search" aria-label="搜索" className="grid size-11 place-items-center rounded-md text-secondary-foreground active:bg-muted md:hidden"><Search className="size-5" /></Link>
          {!isMobile && (user ? (
            <HoverPanel label="消息" width={360} className="max-md:hidden" trigger={
              <span className="relative rounded-md p-2 text-muted-foreground max-md:p-2.5 hover:bg-muted hover:text-foreground">
                <MessageCircle className="size-[18px]" />
                {unread > 0 ? <span className="absolute right-0.5 top-0.5 grid min-w-3.5 place-items-center rounded-full bg-primary px-0.5 text-[8px] leading-3.5 text-white">{unread > 99 ? '99+' : unread}</span> : null}
              </span>
            }>
              {(close) => <NotifyPanel close={close} />}
            </HoverPanel>
          ) : (
            <button type="button" onClick={() => openLogin(pages.href('chat'))} className="relative rounded-md p-2 text-muted-foreground max-md:hidden max-md:p-2.5 hover:bg-muted hover:text-foreground" aria-label="消息"><MessageCircle className="size-[18px]" /></button>
          ))}
          {!isMobile && <HoverPanel label="投稿菜单" width={224} className="hidden md:block" trigger={
            <span className="hidden h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-primary px-3.5 text-xs font-medium text-white hover:bg-primary-deep sm:inline-flex">
              <PenLine className="size-3.5" />投稿<ChevronDown className="size-3" />
            </span>
          }>
            {(close) => (
              <div>
                <div className="grid grid-cols-2 gap-1 p-2">
                  {CREATE_ITEMS.map((c) => {
                    const needCert = Boolean(c.gate) && Boolean(user) && !isCreatorAccount(user);
                    const href = !user ? `/login?next=${c.href}` : needCert ? '/settings/creator' : c.href;
                    return (
                      <Link key={c.href} href={href} onClick={(e) => { close(); if (!user) { e.preventDefault(); openLogin(c.href); } else if (needCert) { e.preventDefault(); router.push('/settings/creator'); } }} className="group flex flex-col items-center gap-1.5 rounded-md px-2 py-3 transition-colors hover:bg-muted/60">
                        <span className="grid size-10 place-items-center transition-transform duration-200 group-hover:-translate-y-0.5" style={{ filter: `drop-shadow(0 3px 5px ${c.color}66)` }}><c.icon className="size-6" /></span>
                        <span className="text-xs font-medium">{c.label}</span>
                        <span className="text-[10px] leading-4 text-muted-foreground">{c.desc}</span>
                      </Link>
                    );
                  })}
                </div>
                <Link href="/content" onClick={close} className="flex items-center gap-2 border-t border-border px-3 py-2.5 text-xs text-muted-foreground transition-colors hover:bg-muted/60 hover:text-primary">
                  <Settings className="size-3.5" />内容中心<ChevronRight className="ml-auto size-3.5" />
                </Link>
              </div>
            )}
          </HoverPanel>}
          {!isMobile && (authLoading ? <HeaderUserSkeleton /> : user ? (
            <HoverPanel label="用户菜单" width={280} className="max-md:hidden" trigger={
              <span className="ml-0.5 flex items-center gap-0.5">
                <UserAvatar user={user} size={32} />
                <ChevronDown className="size-3.5 text-muted-foreground" />
              </span>
            }>
              {(close) => (
                <div>
                  {/* 头部：头像 + 昵称 + 关注/粉丝（参考图口径），去统计宫格/UID 胶囊/箭头圆钮；UID 复制收为昵称旁小图标 */}
                  <div className="flex items-center gap-3 px-4 pb-2 pt-4">
                    <Link href={`/furid/${user.fur_id}`} onClick={close} aria-label="个人主页" className="shrink-0"><UserAvatar user={user} size={44} /></Link>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 text-[14px] font-semibold">
                        <span className="truncate">{user.nickname}</span>
                        <button onClick={copyUid} title={`复制 UID ${user.fur_id}`} className="shrink-0 text-muted-foreground/70 transition-colors hover:text-primary"><Copy className="size-3" /></button>
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Link href={`/furid/${user.fur_id}?tab=following`} onClick={close} className="transition-colors hover:text-primary">关注 {stats.following_count ?? stats.stats?.following ?? 0}</Link>
                        <span className="text-muted-foreground/40">|</span>
                        <Link href={`/furid/${user.fur_id}?tab=followers`} onClick={close} className="transition-colors hover:text-primary">粉丝 {stats.follower_count ?? stats.stats?.followers ?? 0}</Link>
                      </p>
                    </div>
                  </div>
                  <div className="p-2">
                    <Link href={`/furid/${user.fur_id}`} onClick={close} className={menuRow}>
                      <UserRound className={menuIcon} strokeWidth={1.5} />
                      <span className="flex-1">个人主页</span>
                      <ChevronRight className={menuChevron} />
                    </Link>
                    <Link href="/content" onClick={close} className={menuRow}>
                      <FileText className={menuIcon} strokeWidth={1.5} />
                      <span className="flex-1">内容中心</span>
                      <ChevronRight className={menuChevron} />
                    </Link>
                    <label className={cn(menuRow, 'cursor-pointer')}>
                      {dark ? <Sun className={menuIcon} /> : <Moon className={menuIcon} />}
                      <span className="flex-1 text-left">夜间模式</span>
                      <Switch aria-label="夜间模式" checked={dark} onCheckedChange={toggleDark} />
                    </label>
                    <div className="mx-3 my-1 border-t border-border/60" />
                    <button onClick={() => { close(); if (!isMobile) openSettings(); else router.push('/settings'); }} className={menuRow}>
                      <Settings className={menuIcon} strokeWidth={1.5} />
                      <span className="flex-1 text-left">账号设置</span>
                      <ChevronRight className={menuChevron} />
                    </button>
                    {['super', 'admin'].includes(user.role) || user.admin_role_id ? (
                      <Link href="/admin" onClick={close} className={menuRow}>
                        <Shield className={menuIcon} strokeWidth={1.5} />
                        <span className="flex-1">管理后台</span>
                        <ChevronRight className={menuChevron} />
                      </Link>
                    ) : null}
                    <div className="mx-3 my-1 border-t border-border/60" />
                    <button onClick={async () => { close(); await logout(); router.push('/'); }} className={menuRow}>
                      <LogOut className={menuIcon} strokeWidth={1.5} />
                      <span className="flex-1 text-left">退出登录</span>
                    </button>
                  </div>
                </div>
              )}
            </HoverPanel>
          ) : null)}
          {!user && !authLoading ? (
            <Button
              variant="outline"
              size="sm"
              className="h-9 px-3.5 max-md:relative max-md:h-8 max-md:px-2.5 max-md:text-sm max-md:after:absolute max-md:after:inset-x-0 max-md:after:-inset-y-2"
              onClick={() => openLogin(pathname)}
            >
              登录
            </Button>
          ) : null}
        </div>
      </div>
    </header>
  );
}
