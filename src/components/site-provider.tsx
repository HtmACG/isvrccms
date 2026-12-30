'use client';
import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client';
import type { SiteInit } from '@/lib/types';

const SiteContext = React.createContext<SiteInit | null>(null);

export function SiteProvider({ children, initial }: { children: React.ReactNode; initial?: SiteInit | null }) {
  const { data } = useQuery({
    queryKey: ['site-init'],
    queryFn: () => api<SiteInit>('/common/init'),
    initialData: initial ?? undefined,
    staleTime: 60_000,
  });
  // 后台「站点信息 → 主题色」：覆盖前台主色，并由主色派生 accent 系软色（选中 tab、分类chip、菜单选中态、主页封面兜底等），
  // 否则只改 --primary 会出现「紫边粉底」这类配色割裂。
  // 用注入样式表而非内联变量：内联会压过 .dark，导致深色模式拿不到对应的深色派生值。
  const themeColor = data?.site?.themeColor;
  const cardRadius = data?.site?.cardRadius;
  // 后台「站点信息 → 前台圆角角度」：写入全局 CSS 变量，前台卡片、控件、浮层统一读取该变量。
  React.useEffect(() => {
    if (typeof cardRadius === 'number' && Number.isFinite(cardRadius)) {
      const radius = Math.min(32, Math.max(0, Math.round(cardRadius)));
      document.documentElement.style.setProperty('--card-radius', `${radius}px`);
    } else {
      document.documentElement.style.removeProperty('--card-radius');
    }
  }, [cardRadius]);
  React.useEffect(() => {
    const id = 'site-theme-color';
    let el = document.getElementById(id) as HTMLStyleElement | null;
    if (!themeColor || !/^#[0-9a-fA-F]{6}$/.test(themeColor)) { el?.remove(); return; }
    if (!el) { el = document.createElement('style'); el.id = id; document.head.appendChild(el); }
    // primary-ink / accent-foreground 用于浅底上的主题色文字和图标：向深色墨色混合，避免浅主题色（如 #66ccff）直接当文字色看不清
    el.textContent =
      `:root{--primary:${themeColor};--ring:${themeColor};` +
      `--primary-deep:color-mix(in srgb,${themeColor} 86%,#000000);` +
      `--primary-ink:color-mix(in srgb,${themeColor} 50%,#0f172a);` +
      `--accent:color-mix(in srgb,${themeColor} 7%,#ffffff);` +
      `--accent-foreground:color-mix(in srgb,${themeColor} 50%,#0f172a);}` +
      `.dark{--primary:${themeColor};--ring:${themeColor};` +
      `--primary-deep:color-mix(in srgb,${themeColor} 78%,#ffffff);` +
      `--primary-ink:color-mix(in srgb,${themeColor} 72%,#ffffff);` +
      `--accent:color-mix(in srgb,${themeColor} 14%,#212226);` +
      `--accent-foreground:color-mix(in srgb,${themeColor} 72%,#ffffff);}`;
  }, [themeColor]);
  return <SiteContext.Provider value={data ?? null}>{children}</SiteContext.Provider>;
}

export function useSite() {
  return React.useContext(SiteContext);
}