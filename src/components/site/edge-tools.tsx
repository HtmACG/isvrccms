'use client';
import * as React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowUp, MessageCircle, QrCode, Search, UserRound } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { useLoginDialog } from '@/components/site/login-dialog';
import { useSite } from '@/components/site-provider';
import { usePages } from '@/components/use-pages';
import { cn } from '@/lib/utils';

/* 贴边悬浮工具条：悬停显示深色标签胶囊；二维码按钮展开推广面板 */
export function EdgeTools() {
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const { openLogin } = useLoginDialog();
  const site = useSite();
  const pages = usePages();
  const [qrOpen, setQrOpen] = React.useState(false);
  const [wide, setWide] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const mq = window.matchMedia('(min-width: 1440px)');
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  React.useEffect(() => {
    if (!qrOpen) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setQrOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setQrOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [qrOpen]);
  const go = (href: string, auth = false) => { if (auth && !user) openLogin(href); else router.push(href); };
  // 内容详情页宽屏已由左侧悬浮条提供「回顶」，右侧不再重复渲染「一键向上」；中小屏左侧悬浮条隐藏时仍保留
  const detailWithLeftActions = wide && /^\/(?:article|post|detail|work|video)(?:\/|$)/.test(pathname || '');
  const items: { key: string; label: string; icon: React.ElementType; onClick: () => void }[] = [
    ...(detailWithLeftActions ? [] : [{ key: 'top', label: '一键向上', icon: ArrowUp, onClick: () => window.scrollTo({ top: 0, behavior: 'smooth' }) }]),
    { key: 'mine', label: '个人中心', icon: UserRound, onClick: () => go('/mine', true) },
    { key: 'search', label: '搜索', icon: Search, onClick: () => go('/search') },
    // 消息中心与私信已合并为单一「消息」入口
    { key: 'msg', label: '消息', icon: MessageCircle, onClick: () => go(pages.href('chat'), true) },
  ];
  const items2: { key: string; label: string; icon: React.ElementType; onClick: () => void }[] = [
    { key: 'qr', label: '推广二维码', icon: QrCode, onClick: () => setQrOpen((v) => !v) },
  ];
  const renderBtn = (it: { key: string; label: string; icon: React.ElementType; onClick: () => void }, active = false, round = '') => (
    <button key={it.key} type="button" aria-label={it.label} onClick={it.onClick} className={cn('group relative grid size-11 place-items-center text-muted-foreground transition-colors hover:bg-muted/60 hover:text-primary focus-visible:text-primary', round, active && 'text-primary')}>
      <it.icon className="size-4.5" />
      <span className="pointer-events-none absolute right-full top-1/2 -translate-y-1/2 whitespace-nowrap rounded-l-full bg-[#2b2f3a] px-3.5 py-2 text-xs text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">{it.label}</span>
    </button>
  );
  return (
    <div ref={ref} className="site-edge-tools fixed right-0 top-[38%] z-40 hidden flex-col gap-2 lg:flex">
      <div className="flex flex-col rounded-l-lg border border-r-0 border-border bg-card shadow-sm">
        {items.map((it, i) => renderBtn(it, false, i === 0 ? 'rounded-tl-lg' : i === items.length - 1 ? 'rounded-bl-lg' : ''))}
      </div>
      <div className="relative flex flex-col rounded-l-lg border border-r-0 border-border bg-card shadow-sm">
        {items2.map((it, i) => renderBtn(it, it.key === 'qr' && qrOpen, i === 0 ? 'rounded-tl-lg' : 'rounded-bl-lg'))}
        {qrOpen ? (
          <div className="absolute bottom-0 right-full mr-2 w-40 rounded-lg border border-border bg-card p-3 shadow-pop">
            <img src="/brand/promo-qr.png" alt="站点推广二维码" className="size-full rounded-sm" />
            <p className="mt-2 text-center text-[10px] leading-4 text-muted-foreground">扫码手机访问<br /><b className="font-medium text-foreground">{site?.site.name || 'InkCharmSeerPro'}</b></p>
          </div>
        ) : null}
      </div>
    </div>
  );
}