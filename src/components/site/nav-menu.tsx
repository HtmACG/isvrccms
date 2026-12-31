'use client';
import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { BADGE_ICON_MAP, NAV_ICON_MAP } from '@/lib/nav';
import { NAV_TAB_ICON_MAP } from '@/lib/nav-tab-icons';
import type { NavBadgeConfig, NavItemConfig } from '@/lib/nav-config';
import { cn } from '@/lib/utils';

function iconOf(item: NavItemConfig) {
  return item.icon && NAV_ICON_MAP[item.icon] ? NAV_ICON_MAP[item.icon] : null;
}

function pathOfUrl(url: string): string {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return '';
  if (url.startsWith('#')) return '';
  return url.split(/[?#]/)[0] || '/';
}

function isUrlActive(url: string, pathname: string, homePath?: string): boolean {
  const p = pathOfUrl(url);
  if (!p) return false;
  const clean = (pathname || '/').replace(/\/+$/, '') || '/';
  if (p === '/') return clean === '/';
  // 首页被设成其它页面（如文章频道）时，访问根路径 `/` 也要高亮对应导航项
  if (clean === '/' && homePath && p === ((homePath.split(/[?#]/)[0] || '/').replace(/\/+$/, '') || '/')) return true;
  return clean === p || clean.startsWith(`${p}/`);
}

function itemActive(item: NavItemConfig, pathname: string, homePath?: string): boolean {
  if (isUrlActive(item.url, pathname, homePath)) return true;
  return Boolean(item.children?.some((child) => itemActive(child, pathname, homePath)));
}

/** 导航项右上角小徽标（沿用旧导航标签样式，颜色与图标均由后台白名单校验） */
export function NavBadgePill({ badge, className }: { badge?: NavBadgeConfig | null; className?: string }) {
  if (!badge || (!badge.text && !badge.icon)) return null;
  const BadgeIcon = badge.icon ? BADGE_ICON_MAP[badge.icon] : null;
  return (
    <span
      className={cn('inline-flex shrink-0 items-center gap-[2px] rounded-[4px] px-[5px] py-[1px] text-[9px] font-medium leading-[12px] text-white', className)}
      style={{ backgroundColor: badge.color }}
    >
      {BadgeIcon ? <BadgeIcon className="size-2.5" strokeWidth={2.4} /> : null}
      {badge.text}
    </span>
  );
}

/** 导航文字与小角标：角标作为上标固定在文字右上角，不再与文字垂直居中并排 */
export function NavLabel({ label, badge, className, badgeClassName }: { label: string; badge?: NavBadgeConfig | null; className?: string; badgeClassName?: string }) {
  const hasBadge = Boolean(badge && (badge.text || badge.icon));
  return (
    <span className={cn('relative inline-flex min-w-0 items-center', hasBadge && 'mr-3', className)}>
      <span className="truncate">{label}</span>
      {hasBadge ? <NavBadgePill badge={badge} className={cn('pointer-events-none absolute left-full top-[-4px] z-10 ml-0.5 select-none', badgeClassName)} /> : null}
    </span>
  );
}

function NavIcon({ item, className }: { item: NavItemConfig; className?: string }) {
  const Icon = iconOf(item);
  return Icon ? <Icon className={cn('size-3.5 shrink-0', className)} strokeWidth={1.8} /> : null;
}

/** 顶部导航 tab 图标：Phosphor 实心图标，颜色跟随 tab 文字与激活态 */
function NavTabIcon({ item, className }: { item: NavItemConfig; className?: string }) {
  const Icon = item.icon ? NAV_TAB_ICON_MAP[item.icon] : null;
  return Icon ? <Icon aria-hidden className={cn('size-4 shrink-0', className)} weight="fill" /> : null;
}

/** 按 URL 类型选择渲染方式：站内用 Next Link，外链新开窗口（仍会被全站外链防诈骗守卫接管） */
function NavLink({ item, className, onNavigate, children }: { item: NavItemConfig; className?: string; onNavigate?: () => void; children?: React.ReactNode }) {
  const content = children ?? (
    <>
      <NavIcon item={item} className="opacity-70" />
      <NavLabel label={item.label} badge={item.badge} />
    </>
  );
  if (/^https?:\/\//i.test(item.url)) {
    return <a href={item.url} target="_blank" rel="noopener noreferrer" className={className} onClick={onNavigate}>{content}</a>;
  }
  if (item.url.startsWith('#')) {
    return <a href={item.url} className={className} onClick={onNavigate}>{content}</a>;
  }
  if (item.url.startsWith('/')) {
    return <Link href={item.url} className={className} onClick={onNavigate}>{content}</Link>;
  }
  return <span className={className}>{content}</span>;
}

/** 下拉面板里的单行：有子项则右侧弹出二级面板；每一级面板都带阴影 */
function DropdownRow({ item, depth, pathname, homePath, closeAll }: { item: NavItemConfig; depth: number; pathname: string; homePath: string; closeAll: () => void }) {
  const [subOpen, setSubOpen] = React.useState(false);
  const timer = React.useRef<number | undefined>(undefined);
  const hasChildren = Boolean(item.children?.length);
  React.useEffect(() => () => window.clearTimeout(timer.current), []);
  const enter = () => { window.clearTimeout(timer.current); setSubOpen(true); };
  const leave = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setSubOpen(false), 140);
  };
  const active = itemActive(item, pathname, homePath);
  const rowCls = cn(
    'flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm transition-colors hover:bg-muted/70',
    active ? 'font-medium text-primary-ink' : 'text-foreground/85',
  );
  if (!hasChildren) {
    return <NavLink item={item} className={rowCls} onNavigate={closeAll} />;
  }
  return (
    <div className="relative" onMouseEnter={enter} onMouseLeave={leave}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={subOpen}
        onClick={() => setSubOpen((v) => !v)}
        className={rowCls}
      >
        <NavIcon item={item} className="opacity-70" />
        <span className="min-w-0 flex-1"><NavLabel label={item.label} badge={item.badge} badgeClassName="top-[-3px]" /></span>
        <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
      </button>
      {subOpen ? (
        <div className={cn('absolute top-0 z-50 pl-1', depth % 2 === 0 ? 'left-full -mt-1' : 'right-full -mt-1 pr-1 pl-0')}>
          <div className="nav-drop-panel min-w-[184px] max-w-[280px] rounded-md border border-border bg-card py-1.5">
            {item.url ? (
              <NavLink item={{ ...item, badge: undefined }} className="flex items-center gap-2.5 border-b border-border/60 px-3.5 pb-2 pt-1 text-[12px] text-muted-foreground transition-colors hover:text-primary-ink" onNavigate={closeAll}>
                <NavIcon item={item} className="opacity-70" />
                <span className="truncate">前往 {item.label}</span>
              </NavLink>
            ) : null}
            {item.children!.map((child) => (
              <DropdownRow key={child.id} item={child} depth={depth + 1} pathname={pathname} homePath={homePath} closeAll={closeAll} />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** 桌面端顶级下拉导航项：悬停展开、点击切换、外点 / Esc 关闭 */
function DesktopDropdown({ item, pathname, homePath }: { item: NavItemConfig; pathname: string; homePath: string }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  const timer = React.useRef<number | undefined>(undefined);
  const enter = () => { window.clearTimeout(timer.current); setOpen(true); };
  const leave = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(false), 150);
  };
  React.useEffect(() => () => window.clearTimeout(timer.current), []);
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);
  const active = itemActive(item, pathname, homePath);
  return (
    <div ref={ref} className="relative shrink-0" onMouseEnter={enter} onMouseLeave={leave}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'relative flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm transition-colors',
          active ? 'font-semibold text-primary-ink' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
          open && 'bg-muted text-foreground',
        )}
      >
        <NavLabel label={item.label} badge={item.badge} />
        <ChevronDown className={cn('size-3 text-muted-foreground transition-transform', open && 'rotate-180')} />
        {active ? <span className="absolute inset-x-2.5 -bottom-[13px] h-[2px] rounded-full bg-primary-ink" /> : null}
      </button>
      {open ? (
        <div className="absolute left-0 top-full z-50 pt-1.5">
          <div className="nav-drop-panel min-w-[196px] max-w-[280px] rounded-md border border-border bg-card py-1.5">
            {item.url ? (
              <NavLink item={{ ...item, badge: undefined }} className="flex items-center gap-2.5 border-b border-border/60 px-3.5 pb-2 pt-1 text-[12px] text-muted-foreground transition-colors hover:text-primary-ink" onNavigate={() => setOpen(false)}>
                <NavTabIcon item={item} />
                <span className="truncate">前往 {item.label}</span>
              </NavLink>
            ) : null}
            {item.children!.map((child) => (
              <DropdownRow key={child.id} item={child} depth={0} pathname={pathname} homePath={homePath} closeAll={() => setOpen(false)} />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** 桌面端顶部导航：数据完全来自后台「页面管理 → 导航栏设置」 */
export function DesktopNav({ items, homePath = '/' }: { items: NavItemConfig[]; homePath?: string }) {
  const pathname = usePathname() || '/';
  return (
    <nav className="hidden shrink-0 items-center gap-1 min-[1100px]:flex" aria-label="主导航">
      {items.map((item) => {
        if (item.children?.length) return <DesktopDropdown key={item.id} item={item} pathname={pathname} homePath={homePath} />;
        const active = isUrlActive(item.url, pathname, homePath);
        return (
          <NavLink
            key={item.id}
            item={item}
            className={cn(
              'relative flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm transition-colors',
              active ? 'font-semibold text-primary-ink' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            <NavLabel label={item.label} badge={item.badge} />
            {active ? <span className="absolute inset-x-2.5 -bottom-[13px] h-[2px] rounded-full bg-primary-ink" /> : null}
          </NavLink>
        );
      })}
    </nav>
  );
}