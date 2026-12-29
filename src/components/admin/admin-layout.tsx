'use client';
import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Bell, ChevronDown, ChevronLeft, ChevronRight, FileText, Flag, Gauge, Image as ImageIcon, Layers, LayoutDashboard, LayoutGrid, Link2, LogOut, Menu, MessageSquare, Moon, ScrollText, Settings, ShieldCheck, StickyNote, Sun, Tags, UserCheck, Users, X, Megaphone, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { useSite } from '@/components/site-provider';
import { UserAvatar } from '@/components/user-avatar';
import { cn } from '@/lib/utils';

const groups = [
  { title: '', items: [{ href: '/admin', label: '工作台', icon: LayoutDashboard }] },
  { title: '内容管理', items: [
    { href: '/admin/content', label: '内容列表', icon: FileText },
    { href: '/admin/comments', label: '评论管理', icon: MessageSquare },
    { href: '/admin/reports', label: '举报处理', icon: Flag },
    { href: '/admin/bottle', label: '留言墙审核', icon: StickyNote },
    { href: '/admin/media', label: '媒体库', icon: ImageIcon },
    { href: '/admin/messages', label: '私信管理', icon: MessageSquare },
    { href: '/admin/votes', label: '投票管理', icon: Gauge },
    { href: '/admin/recycle', label: '回收站', icon: Trash2 },
  ] },
  { title: '用户管理', items: [
    { href: '/admin/users', label: '用户列表', icon: Users },
    { href: '/admin/realname', label: '实名认证', icon: UserCheck },
    { href: '/admin/certs', label: '认证申请', icon: ShieldCheck },
    { href: '/admin/cert-templates', label: '认证模板', icon: Layers },
    { href: '/admin/roles', label: '角色权限', icon: Layers },
    { href: '/admin/admins', label: '管理员列表', icon: UserCheck },
  ] },
  { title: '运营管理', items: [
    { href: '/admin/blocks', label: '内容模块化', icon: LayoutGrid },
    { href: '/admin/categories', label: '分类管理', icon: SlidersHorizontal },
    { href: '/admin/tags', label: '标签管理', icon: Tags },
    { href: '/admin/banners', label: '横幅管理', icon: ImageIcon },
    { href: '/admin/links', label: '友情链接', icon: Link2 },
    { href: '/admin/announcements', label: '公告管理', icon: Megaphone },
    { href: '/admin/sensitive', label: '敏感词', icon: ShieldCheck },
  ] },
  { title: '系统', items: [
    { href: '/admin/settings', label: '系统设置', icon: Settings },
    { href: '/admin/logs', label: '操作日志', icon: ScrollText },
    { href: '/admin/notifications', label: '通知管理', icon: Bell },
  ] },
];

export function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === '/admin/login') return <>{children}</>;
  return <AdminShell>{children}</AdminShell>;
}

function AdminShell({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const site = useSite();
  const router = useRouter();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobile, setMobile] = React.useState(false);
  const [dark, setDark] = React.useState(false);
  const [menu, setMenu] = React.useState(false);
  const menuRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [menu]);
  React.useEffect(() => {
    if (!loading && (!user || (!['super', 'admin'].includes(user.role) && !user.admin_role_id))) router.replace('/admin/login');
  }, [user, loading, router]);
  React.useEffect(() => { document.documentElement.classList.toggle('dark', dark); }, [dark]);
  const allItems = groups.flatMap((g) => g.items);
  const current = allItems.find((i) => pathname === i.href) || allItems.find((i) => pathname.startsWith(i.href) && i.href !== '/admin') || allItems[0];
  if (loading || !user) return <div className="grid min-h-dvh place-items-center bg-background text-xs text-slate-400">加载中...</div>;
  return (
    <div className="min-h-dvh bg-background text-slate-700 dark:bg-[#17181b] dark:text-slate-200">
      {mobile ? <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => setMobile(false)} /> : null}
      <aside className={cn('fixed inset-y-0 left-0 z-50 flex w-[220px] max-w-[82vw] flex-col border-r border-slate-200 bg-white transition-transform dark:border-slate-800 dark:bg-[#212226] lg:translate-x-0', collapsed && 'lg:w-[64px]', mobile ? 'translate-x-0' : '-translate-x-full')}>
        <div className="flex h-14 items-center gap-2 border-b border-slate-100 px-4 dark:border-slate-800">
          {site?.site.logo ? <img src={site.site.logo} alt="" className="size-8 shrink-0" /> : <span className="grid size-8 shrink-0 place-items-center rounded-md bg-admin text-sm font-bold text-white">F</span>}
          {!collapsed ? <div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{site?.site.name || 'InkCharmSeerPro'}</p><p className="text-[10px] text-slate-400">管理控制台</p></div> : null}
          <button onClick={() => setMobile(false)} aria-label="关闭菜单" className="ml-auto rounded-md p-2 text-slate-400 hover:bg-slate-100 lg:hidden dark:hover:bg-slate-800"><X className="size-4" /></button>
        </div>
        <nav className="flex-1 overflow-y-auto px-2 py-2">
          {groups.map((group) => (
            <div key={group.title || 'main'} className="mb-1">
              {group.title && !collapsed ? <p className="px-2 pb-1 pt-2 text-[10px] text-slate-400">{group.title}</p> : null}
              {group.items.map((item) => {
                const active = pathname === item.href || (item.href !== '/admin' && pathname.startsWith(`${item.href}/`));
                return <Link key={item.href} href={item.href} onClick={() => setMobile(false)} title={item.label} className={cn('mb-0.5 flex items-center gap-2 rounded-md px-2.5 py-2.5 text-xs transition-colors lg:py-2', active ? 'bg-admin-soft font-medium text-admin' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800')}>
                  <item.icon className="size-4 shrink-0" />{!collapsed ? <span className="truncate">{item.label}</span> : null}
                </Link>;
              })}
            </div>
          ))}
        </nav>
        <button onClick={() => setCollapsed((v) => !v)} className="hidden h-10 items-center justify-center border-t border-slate-100 text-slate-400 hover:text-slate-600 dark:border-slate-800 lg:flex">{collapsed ? <ChevronRight className="size-4" /> : <ChevronLeft className="size-4" />}</button>
      </aside>
      <div className={cn('transition-all lg:pl-[220px]', collapsed && 'lg:pl-[64px]')}>
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-slate-200 bg-white px-3 sm:gap-3 sm:px-4 dark:border-slate-800 dark:bg-[#212226]">
          <button onClick={() => setMobile(true)} aria-label="打开菜单" className="grid size-9 shrink-0 place-items-center rounded-md text-slate-500 hover:bg-slate-100 lg:hidden dark:hover:bg-slate-800"><Menu className="size-5" /></button>
          <div className="flex min-w-0 items-center gap-1.5 text-xs text-slate-400"><Link href="/admin" className="shrink-0 hover:text-slate-600 dark:hover:text-slate-300">首页</Link><ChevronRight className="size-3 shrink-0" /><span className="truncate text-slate-700 dark:text-slate-200">{current?.label}</span></div>
          <div className="ml-auto flex items-center gap-1">
            <Link href="/admin/reports" className="relative rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><Bell className="size-4" /><span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-red-500" /></Link>
            <button onClick={() => setDark((v) => !v)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">{dark ? <Sun className="size-4" /> : <Moon className="size-4" />}</button>
            <div className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" />
            <div className="relative" ref={menuRef}>
              <button onClick={() => setMenu((v) => !v)} aria-haspopup="menu" aria-expanded={menu} className="flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-slate-50 dark:hover:bg-slate-800"><UserAvatar user={user} size={28} /><span className="hidden text-xs sm:block">{user.nickname}</span><ChevronDown className={cn('size-3 text-slate-400 transition-transform', menu && 'rotate-180')} /></button>
              {menu ? <div role="menu" className="absolute right-0 top-10 w-44 rounded-md border border-slate-200 bg-white p-1 shadow-pop dark:border-slate-700 dark:bg-[#2a2b30]">
                <Link href="/" onClick={() => setMenu(false)} className="block rounded-md px-2 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800">返回前台</Link>
                <Link href="/admin/profile" onClick={() => setMenu(false)} className="block rounded-md px-2 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800">个人中心</Link>
                <Link href="/admin/settings" onClick={() => setMenu(false)} className="block rounded-md px-2 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800">系统设置</Link>
                <button onClick={async () => { setMenu(false); await logout(); router.push('/admin/login'); }} className="flex w-full items-center gap-1 rounded-md px-2 py-2 text-left text-xs text-red-500 hover:bg-red-50"><LogOut className="size-3.5" />退出登录</button>
              </div> : null}
            </div>
          </div>
        </header>
        <main className="p-3 sm:p-4 lg:p-5">{children}</main>
      </div>
    </div>
  );
}
