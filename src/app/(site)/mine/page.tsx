'use client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bookmark, ChevronRight, Clock3, FileText, Flag, Heart, LogOut, Settings, ShieldCheck, UserRound } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { useSite } from '@/components/site-provider';
import { useLoginDialog } from '@/components/site/login-dialog';
import { UserAvatar } from '@/components/user-avatar';
import { api } from '@/lib/client';
import { cn, formatCount } from '@/lib/utils';
import { MinePageSkeleton } from '@/components/skeletons';

const quick = [
  { href: '/mine/list/favorites', label: '收藏', icon: Bookmark, tile: 'bg-amber-50 text-amber-500 dark:bg-amber-500/10' },
  { href: '/mine/list/likes', label: '喜欢', icon: Heart, tile: 'bg-accent text-primary' },
  { href: '/mine/list/history', label: '历史', icon: Clock3, tile: 'bg-violet-50 text-violet-500 dark:bg-violet-500/10' },
  { href: '/mine/list/drafts', label: '草稿', icon: FileText, tile: 'bg-emerald-50 text-emerald-500 dark:bg-emerald-500/10' },
  { href: '/settings/reports', label: '我的举报', icon: Flag, tile: 'bg-red-50 text-red-500 dark:bg-red-500/10' },
];

const cells = [
  { label: '设置', href: '/settings', icon: Settings },
  { label: '服务协议与社区规则', href: '/settings/agreement', icon: ShieldCheck },
  { label: '隐私政策', href: '/settings/agreement', icon: ShieldCheck },
  { label: '账户注销协议', href: '/settings/agreement', icon: UserRound },
];

export default function MinePage() {
  const { user, loading, logout } = useAuth();
  const { openLogin } = useLoginDialog();
  const site = useSite();
  const router = useRouter();
  const [me, setMe] = React.useState<any>(null);
  // 需登录页面：未登录直接唤起登录弹窗（每次进入只弹一次，关闭后不立即重弹）
  const askedLogin = React.useRef(false);
  React.useEffect(() => {
    if (loading) return;
    if (user) { askedLogin.current = false; return; }
    if (askedLogin.current) return;
    askedLogin.current = true;
    openLogin('/mine');
  }, [loading, openLogin, user]);
  React.useEffect(() => { if (user) api<any>('/auth/me').then(setMe).catch(() => {}); }, [user]);
  if (!user) return <MinePageSkeleton />;
  return (
    <div className="page-wrap max-w-3xl pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-6 md:py-4">
      <div className="card-surface p-4">
        <Link href={`/furid/${user.fur_id}`} className="flex items-center gap-3">
          <UserAvatar user={user} size={58} badges />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5"><span className="text-lg font-bold">{user.nickname}</span>{user.certified ? <span className="rounded-sm bg-admin-soft px-1.5 text-[10px] leading-4 text-admin">认证</span> : null}</div>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">UID {user.fur_id} · {user.bio || '这个人很神秘，什么都没有写'}</p>
          </div>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground/70" />
        </Link>
        <div className="mt-4 grid grid-cols-4 divide-x divide-border/60 overflow-hidden rounded-lg bg-muted/50 text-center">
          {([['内容', me?.stats?.posts || 0], ['粉丝', me?.stats?.followers || 0], ['关注', me?.stats?.following || 0], ['获赞', me?.stats?.likes || 0]] as [string, number][]).map(([label, value]) => (
            <div key={label} className="px-1 py-2.5">
              <b className="stat-num block text-lg font-bold leading-6">{formatCount(Number(value))}</b>
              <span className="mt-0.5 block text-[11px] text-muted-foreground">{label}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="card-surface mt-3 p-4">
        <h2 className="mb-3.5 text-sm font-semibold">快捷功能</h2>
        <div className="grid grid-cols-5 gap-1 sm:gap-4">
          {quick.map((item) => <Link key={item.href} href={item.href} className="flex min-h-16 flex-col items-center justify-start gap-1.5 rounded-md py-1.5 text-secondary-foreground active:bg-muted/50"><span className={cn('grid size-11 place-items-center rounded-lg sm:size-12', item.tile)}><item.icon className="size-5" strokeWidth={1.8} /></span><span className="whitespace-nowrap text-xs leading-4">{item.label}</span></Link>)}
        </div>
        <div className="mt-2.5 border-t border-border/70 pt-1.5">
          {cells.map((item) => <Link key={item.label} href={item.href} className="flex min-h-11 items-center gap-2.5 rounded-md px-2 py-3 text-sm active:bg-muted"><item.icon className="size-[18px] text-muted-foreground" />{item.label}<ChevronRight className="ml-auto size-4 text-muted-foreground/70" /></Link>)}
          <button onClick={async () => { await logout(); router.push('/'); }} className="flex min-h-11 w-full items-center gap-2.5 rounded-md px-2 py-3 text-sm text-destructive active:bg-muted"><LogOut className="size-[18px]" />退出登录</button>
        </div>
      </div>
      <p className="mt-6 text-center text-[11px] leading-5 text-muted-foreground">Copyright © 2024-{new Date().getFullYear()} {site?.site.name || 'InkCharmSeerPro'} All Rights Reserved.</p>
      {site?.site.icp || site?.site.police ? <p className="mt-1 flex flex-wrap items-center justify-center gap-x-4 text-[11px] text-muted-foreground">{site?.site.icp ? <span>{site.site.icp}</span> : null}{site?.site.police ? <span>{site.site.police}</span> : null}</p> : null}
    </div>
  );
}