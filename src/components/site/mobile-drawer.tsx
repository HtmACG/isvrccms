'use client';
import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { ChevronDown, ChevronRight, Copy, FileText, Folder, Link2, LogOut, Menu, MessageSquareText, Moon, PenLine, Search, Settings, Shield, ShieldBan, Sun, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/auth-provider';
import { useSite } from '@/components/site-provider';
import { useLoginDialog } from '@/components/site/login-dialog';
import { UserAvatar } from '@/components/user-avatar';
import { NAV_ICON_MAP } from '@/lib/nav';
import { NavLabel } from '@/components/site/nav-menu';
import { usePages } from '@/components/use-pages';
import { useMessageUnread } from '@/components/use-message-unread';
import { cn, copyText } from '@/lib/utils';
import type { NavItemConfig } from '@/lib/nav-config';

function isUrlActive(url: string, pathname: string, homePath?: string): boolean {
  if (!url || /^https?:\/\//i.test(url) || url.startsWith('#')) return false;
  const p = (url.split(/[?#]/)[0] || '/').replace(/\/+$/, '') || '/';
  const clean = (pathname || '/').replace(/\/+$/, '') || '/';
  if (p === '/') return clean === '/';
  if (clean === '/' && homePath && p === ((homePath.split(/[?#]/)[0] || '/').replace(/\/+$/, '') || '/')) return true;
  return clean === p || clean.startsWith(`${p}/`);
}

function itemActive(item: NavItemConfig, pathname: string, homePath?: string): boolean {
  return isUrlActive(item.url, pathname, homePath) || Boolean(item.children?.some((c) => itemActive(c, pathname, homePath)));
}

/** 移动端抽屉导航项：无子项直接跳转；有子项点击展开，子级列表同样带阴影 */
function MobileNavNode({ item, depth, pathname, homePath, onNavigate, row, iconBox }: {
  item: NavItemConfig;
  depth: number;
  pathname: string;
  homePath: string;
  onNavigate: () => void;
  row: string;
  iconBox: string;
}) {
  const [open, setOpen] = React.useState(depth === 0 && Boolean(item.children?.length) && itemActive(item, pathname, homePath));
  const children = item.children || [];
  const active = itemActive(item, pathname, homePath);
  const Icon = (item.icon ? NAV_ICON_MAP[item.icon] : null) || (children.length ? Folder : Link2);
  const box = cn(iconBox, depth > 0 && 'size-6', active && 'bg-accent text-accent-foreground');
  if (children.length) {
    return (
      <div>
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={cn(row, active ? 'font-medium text-accent-foreground' : 'text-foreground/80')}>
          <span className={box}><Icon className={depth > 0 ? 'size-3.5' : 'size-4'} /></span>
          <span className="flex min-w-0 flex-1 items-center text-left"><NavLabel label={item.label} badge={item.badge} badgeClassName="top-[-3px]" /></span>
          <ChevronDown className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
        </button>
        {open ? (
          <div className="dropdown-shadow ml-3 mt-1 space-y-0.5 rounded-md border border-border bg-card p-1.5">
            {children.map((child) => <MobileNavNode key={child.id} item={child} depth={depth + 1} pathname={pathname} homePath={homePath} onNavigate={onNavigate} row={row} iconBox={iconBox} />)}
          </div>
        ) : null}
      </div>
    );
  }
  const cls = cn(row, active ? 'bg-accent font-medium text-accent-foreground' : 'text-foreground/80');
  const inner = (
    <>
      <span className={box}><Icon className={depth > 0 ? 'size-3.5' : 'size-4'} /></span>
      <span className="flex min-w-0 flex-1 items-center"><NavLabel label={item.label} badge={item.badge} badgeClassName="top-[-3px]" /></span>
    </>
  );
  if (/^https?:\/\//i.test(item.url)) {
    return <a href={item.url} target="_blank" rel="noopener noreferrer" onClick={onNavigate} className={cls}>{inner}</a>;
  }
  if (item.url.startsWith('#')) {
    return <a href={item.url} onClick={onNavigate} className={cls}>{inner}</a>;
  }
  if (item.url.startsWith('/')) {
    return <Link href={item.url} onClick={onNavigate} className={cls}>{inner}</Link>;
  }
  return <span className={cls}>{inner}</span>;
}

/* 移动端侧边抽屉：导航 + 投稿 + 账号服务，替代桌面悬停菜单；桌面（≥1100px）不渲染触发器 */
export function MobileMenu() {
  const [open, setOpen] = React.useState(false);
  const site = useSite();
  const { user, logout } = useAuth();
  const { openLogin } = useLoginDialog();
  const router = useRouter();
  const pathname = usePathname();
  React.useEffect(() => {
    if (!open) return;
    const wide = window.matchMedia('(min-width: 1100px)');
    const closeIfWide = () => { if (wide.matches) setOpen(false); };
    wide.addEventListener('change', closeIfWide);
    return () => wide.removeEventListener('change', closeIfWide);
  }, [open]);
  // 页面管理 / 导航栏设置：抽屉导航的顺序、文字、图标、URL 与嵌套关系全部来自后台配置
  const pages = usePages();
  const navItems = pages.nav;
  // 消息中心与私信合并后的统一未读徽标
  const { total: unread } = useMessageUnread();
  const [dark, setDark] = React.useState(false);
  React.useEffect(() => { setDark(document.documentElement.classList.contains('dark')); }, [open]);
  const toggleDark = () => {
    const on = !dark;
    setDark(on);
    document.documentElement.classList.toggle('dark', on);
    localStorage.setItem('isvrc_theme', on ? 'dark' : 'light');
  };
  const close = () => setOpen(false);
  const copyUid = async () => {
    try { if (await copyText(String(user?.fur_id || ''))) toast.success('UID 已复制'); else toast.error('复制失败'); } catch { toast.error('复制失败'); }
  };
  const row = 'flex min-h-11 w-full items-center gap-2.5 rounded-md px-3 py-2.5 text-left text-[14px] transition-colors hover:bg-muted/60 active:opacity-70';
  const iconBox = 'grid size-7 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground';
  return (
    <>
      <button type="button" aria-label="打开菜单" aria-expanded={open} onClick={() => setOpen(true)} className="-ml-2 grid size-11 place-items-center rounded-md text-secondary-foreground active:bg-muted min-[1100px]:hidden">
        <Menu className="size-5" />
      </button>
      <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
        <DialogPrimitive.Portal>
          <div className="modal-layer">
            <DialogPrimitive.Overlay className="overlay-anim pointer-events-auto absolute inset-0 bg-black/45 min-[1100px]:hidden" />
            <DialogPrimitive.Content
              aria-label="站点菜单"
              className="drawer-anim pointer-events-auto absolute inset-y-0 left-0 z-10 flex w-[320px] max-w-[88vw] pl-[env(safe-area-inset-left)] flex-col bg-card pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] shadow-pop-lg outline-none min-[1100px]:hidden"
            >
            <DialogPrimitive.Title className="sr-only">站点菜单</DialogPrimitive.Title>
            <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
              <span className="flex min-w-0 items-center gap-2 truncate text-[14px] font-semibold">
                {site?.site.logo ? <img src={site.site.logo} alt="" className={cn('h-7 object-contain', site?.site.logoMode === 'image' ? 'max-w-[180px]' : 'max-w-[110px]')} /> : null}
                {site?.site.logoMode === 'image' ? null : site?.site.name || 'InkCharmSeerPro'}
              </span>
              <DialogPrimitive.Close aria-label="关闭菜单" className="grid size-11 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted"><X className="size-4.5" /></DialogPrimitive.Close>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
              {user ? (
                <div className="rounded-lg bg-muted/40 p-3">
                  <div className="flex items-center gap-2.5">
                    <Link href={`/furid/${user.fur_id}`} onClick={close} className="shrink-0 rounded-full ring-2 ring-card"><UserAvatar user={user} size={44} badges /></Link>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold">{user.nickname}</p>
                    </div>
                    <Link href={`/furid/${user.fur_id}`} onClick={close} aria-label="个人主页" className="grid size-8 shrink-0 place-items-center rounded-full bg-card text-muted-foreground shadow-sm"><ChevronRight className="size-4" /></Link>
                  </div>
                  <button onClick={copyUid} className="mt-2 inline-flex items-center gap-1 rounded-full bg-muted px-2 py-1 text-[10px] text-muted-foreground active:opacity-70">UID {user.fur_id}<Copy className="size-2.5" /></button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={() => { close(); openLogin(pathname); }} className="h-10 rounded-md bg-primary text-[13px] font-medium text-white active:opacity-85">登录</button>
                  <button onClick={() => { close(); openLogin(pathname, 'register'); }} className="h-10 rounded-md border border-border bg-card text-[13px] font-medium active:opacity-70">注册</button>
                </div>
              )}
              <nav className="mt-3 space-y-0.5" aria-label="站点导航">
                {navItems.map((item) => (
                  <MobileNavNode key={item.id} item={item} depth={0} pathname={pathname || '/'} homePath={pages.homePath} onNavigate={close} row={row} iconBox={iconBox} />
                ))}
              </nav>
              <p className="mt-4 px-1 text-[11px] font-medium text-muted-foreground">服务</p>
              <div className="mt-1.5 space-y-0.5">
                <Link href={pages.href('search')} onClick={close} className={row}><span className={iconBox}><Search className="size-4" /></span><span className="flex-1">搜索</span></Link>
                <Link href={pages.href('chat')} onClick={close} className={row}><span className={iconBox}><MessageSquareText className="size-4" /></span><span className="flex-1">消息</span>{unread > 0 ? <span className="stat-num grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[9px] leading-4 text-white">{unread > 99 ? '99+' : unread}</span> : null}</Link>
                <Link href="/blackhouse" onClick={close} className={row}><span className={iconBox}><ShieldBan className="size-4" /></span><span className="flex-1">小黑屋</span></Link>
                <button onClick={() => { close(); router.push(pages.href('settings')); }} className={row}><span className={iconBox}><Settings className="size-4" /></span><span className="flex-1">账号设置</span></button>
                <button onClick={toggleDark} className={row}>
                  <span className={iconBox}>{dark ? <Sun className="size-4" /> : <Moon className="size-4" />}</span>
                  <span className="flex-1">{dark ? '浅色模式' : '深色模式'}</span>
                  <span className={cn('relative h-4 w-7 shrink-0 rounded-full transition-colors', dark ? 'bg-primary' : 'bg-muted-foreground/30')}><i className={cn('absolute top-0.5 size-3 rounded-full bg-white shadow-sm transition-all', dark ? 'left-3.5' : 'left-0.5')} /></span>
                </button>
                {user && (['super', 'admin'].includes(user.role) || user.admin_role_id) ? (
                  <Link href="/admin" onClick={close} className={row}><span className="grid size-7 shrink-0 place-items-center rounded-md bg-admin-soft text-admin"><Shield className="size-4" /></span><span className="flex-1">管理后台</span></Link>
                ) : null}
                {user ? (
                  <button onClick={async () => { close(); await logout(); router.push('/'); }} className={cn(row, 'text-rose-600')}>
                    <span className="grid size-7 shrink-0 place-items-center rounded-md bg-rose-50 text-rose-500 dark:bg-rose-500/10"><LogOut className="size-4" /></span>
                    <span className="flex-1">退出登录</span>
                  </button>
                ) : null}
              </div>
            </div>
            <div className="flex shrink-0 items-center justify-center gap-4 border-t border-border px-4 py-3 text-[11px] text-muted-foreground">
              <Link href="/settings/agreement" onClick={close} className="active:opacity-70">协议</Link>
              <Link href="/faq" onClick={close} className="active:opacity-70">FAQ</Link>
              <Link href="/links" onClick={close} className="active:opacity-70">友情链接</Link>
            </div>
          </DialogPrimitive.Content>
          </div>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}