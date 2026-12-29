'use client';
import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { FileText, Home, Image as ImageIcon, MessageCircle, Plus, UserRound } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { useLoginDialog } from '@/components/site/login-dialog';
import { CREATE_ITEMS } from '@/lib/nav';
import { isCreatorAccount } from '@/lib/roles';
import { usePages, useCurrentPage } from '@/components/use-pages';
import { useMessageUnread } from '@/components/use-message-unread';
import { cn } from '@/lib/utils';
import { usePresence } from '@/components/use-presence';
import { useIsMobile } from '@/lib/viewport';

/** 左侧两项固定：首页（跟随「站点首页」设置）+ 图文；中间发布，右侧消息 + 我的 */
const LEFT_KEYS = ['home', 'explore'] as const;
const RIGHT_KEYS = ['chat', 'mine'] as const;

export function MobileNav() {
  const isMobile = useIsMobile();
  const router = useRouter();
  const { user } = useAuth();
  const { openLogin } = useLoginDialog();
  const pages = usePages();
  const current = useCurrentPage();
  // 消息中心与私信合并：底栏「消息」徽标 = 通知未读 + 私信未读
  const { total: unread } = useMessageUnread();
  const [pubOpen, setPubOpen] = React.useState(false);
  const pubPresence = usePresence(pubOpen, 240);
  const itemOf = (key: 'home' | 'explore' | 'chat' | 'mine') => {
    const meta = { home: '首页', explore: '图文', chat: '消息', mine: '我的' }[key];
    const icon = { home: Home, explore: ImageIcon, chat: MessageCircle, mine: UserRound }[key];
    // 首页项在「站点首页」被设成图文等页面后，应该指向那个真实首页地址
    const href = key === 'home' ? pages.homePath : pages.href(key);
    const isActive = key === 'home' ? current.key === pages.home : current.key === key;
    return { id: key, href, label: meta, icon, active: isActive };
  };
  const items = [...LEFT_KEYS.map(itemOf), ...RIGHT_KEYS.map(itemOf)];
  // 尺寸检测驱动：桌面模式不渲染底栏树（同一页面就地切换，无独立移动页）
  if (!isMobile) return null;
  return (
    <>
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto grid h-14 max-w-md grid-cols-5 items-center">
        {items.slice(0, 2).map((item) => <NavItem key={item.id} href={item.href} label={item.label} icon={item.icon} active={item.active} />)}
        <div className="flex justify-center">
          <button
            onClick={() => (user ? setPubOpen(true) : openLogin('/publish/post'))}
            className="grid h-10 w-12 place-items-center rounded-md bg-primary text-white active:opacity-85"
            aria-label="发布"
            aria-expanded={pubOpen}
          >
            <Plus className="size-5" strokeWidth={2.5} />
          </button>
        </div>
        {items.slice(2).map((item) => <NavItem key={item.id} href={item.href} label={item.label} icon={item.icon} active={item.active} badge={item.id === 'chat' ? unread : 0} />)}
      </div>
    </nav>
    {pubPresence.mounted ? (
      <div data-state={pubPresence.state} className="overlay-anim fixed inset-0 z-[100] bg-black/40" onClick={() => setPubOpen(false)}>
        <div data-state={pubPresence.state} className="sheet-anim absolute inset-x-0 bottom-0 max-h-[82dvh] overflow-y-auto rounded-t-2xl bg-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
          <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-muted" />
          <p className="mb-3 text-center text-sm font-semibold">发布内容</p>
          <div className="grid grid-cols-4 gap-2">
            {CREATE_ITEMS.map((c) => {
              const needCert = Boolean(c.gate) && Boolean(user) && !isCreatorAccount(user);
              const href = !user ? `/login?next=${c.href}` : needCert ? '/settings/creator' : c.href;
              return (
                <Link key={c.href} href={href} onClick={(e) => { setPubOpen(false); if (!user) { e.preventDefault(); openLogin(c.href); } else if (needCert) { e.preventDefault(); router.push('/settings/creator'); } }} className="flex flex-col items-center gap-1.5 rounded-md px-1 py-2.5 active:bg-muted/60">
                  <span className="grid size-11 place-items-center" style={{ filter: `drop-shadow(0 3px 5px ${c.color}66)` }}><c.icon className="size-6" /></span>
                  <span className="text-[12px] leading-4">{c.label}</span>
                </Link>
              );
            })}
          </div>
          <Link href="/content" onClick={() => setPubOpen(false)} className="mt-3 flex min-h-11 items-center justify-center gap-1.5 rounded-md bg-muted/60 py-3 text-sm active:bg-muted"><FileText className="size-4" />内容中心</Link>
          <button onClick={() => setPubOpen(false)} className="mt-2 min-h-11 w-full rounded-md py-3 text-sm text-muted-foreground active:bg-muted/60">取消</button>
        </div>
      </div>
    ) : null}
    </>
  );
}

function NavItem({ href, label, icon: Icon, active, badge = 0 }: { href: string; label: string; icon: typeof Home; active: boolean; badge?: number }) {  return (
    <Link href={href} aria-current={active ? 'page' : undefined} className={cn('relative flex h-full flex-col items-center justify-center gap-1 text-[11px] leading-none', active ? 'font-semibold text-primary-ink' : 'text-secondary-foreground')}>
      <span className={cn('relative', active ? 'text-primary' : 'text-secondary-foreground/80')}>
        <Icon className="size-[23px]" strokeWidth={active ? 2.2 : 1.9} />
        {badge > 0 ? <span className="stat-num absolute -right-2.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-medium leading-none text-white">{badge > 99 ? '99+' : badge}</span> : null}
      </span>
      <span>{label}</span>
    </Link>
  );
}