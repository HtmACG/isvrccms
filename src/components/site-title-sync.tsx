'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useSite } from '@/components/site-provider';

/** 自带独立标题的页面（与各自 page.tsx 的 metadata.title 保持一致） */
const PAGE_TITLES: Record<string, string> = {
  '/leave': '外链安全提示',
};

const FALLBACK_TITLE = 'IsvrcCMS';

/**
 * 浏览器标签标题同步：站点标题来自后台「站点信息 → 浏览器标签标题」（留空回退站点名称）。
 * Next 的根 metadata 是构建期静态值，后台改标题后无需重新构建即可在已打开的页面生效。
 */
export function SiteTitleSync() {
  const site = useSite();
  const pathname = usePathname();
  const title = String(site?.site?.browserTitle || site?.site?.name || FALLBACK_TITLE).trim() || FALLBACK_TITLE;

  useEffect(() => {
    if (pathname?.startsWith('/article/')) return;
    const apply = () => {
      const pageTitle = pathname ? PAGE_TITLES[pathname] : undefined;
      const next = pageTitle ? `${pageTitle} - ${title}` : title;
      if (document.title !== next) document.title = next;
    };
    apply();
    // Next 的 metadata 更新可能在同一轮提交中稍后写 document.title，下一拍再兜一次
    const timer = window.setTimeout(apply, 60);
    return () => window.clearTimeout(timer);
  }, [title, pathname]);

  return null;
}