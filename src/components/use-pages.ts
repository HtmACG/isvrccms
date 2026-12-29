'use client';
import * as React from 'react';
import { usePathname } from 'next/navigation';
import { useSite } from '@/components/site-provider';
import type { SiteInit } from '@/lib/types';
import {
  PAGE_META,
  RESERVED_PATHS,
  defaultPageConfig,
  homeKeyOf,
  matchPageKey,
  pageHref,
  type PageConfigMap,
  type PageKey,
} from '@/lib/pages';
import { defaultNavConfig, type NavItemConfig } from '@/lib/nav-config';

/**
 * 前台页面配置的统一入口。
 *
 * 后台「页面管理」保存的是 settings.page_config，经 /api/common/init 下发成 SiteInit['pages']；
 * 前台所有用到路径的地方（导航、Logo、移动端底栏、首页内容切换、禁用拦截、详情页链接）
 * 都必须走这里，否则改完路径会出现「导航变了但卡片链接没变」的半截状态。
 *
 * 首屏 init 还没回来时回落到默认配置，保证永远有可用路径，不会渲染出空 href。
 */

export type PageConfigLite = { path: string; enabled: boolean };

const FALLBACK: PageConfigMap = defaultPageConfig();

function toMap(pages: SiteInit['pages']): PageConfigMap {
  if (!pages?.items) return FALLBACK;
  const out: PageConfigMap = {};
  for (const meta of PAGE_META) {
    const item = pages.items[meta.key];
    out[meta.key] = {
      key: meta.key,
      path: typeof item?.path === 'string' && item.path ? item.path : meta.path,
      enabled: meta.disableable ? item?.enabled !== false : true,
      isHome: pages.home === meta.key,
    } as never;
  }
  return out;
}

export function usePageConfig(): PageConfigMap {
  const site = useSite();
  return React.useMemo(() => toMap(site?.pages), [site?.pages]);
}

export function usePages() {
  const config = usePageConfig();
  const site = useSite();

  const home = React.useMemo(() => homeKeyOf(config), [config]);

  /** 某页面 key 的实际地址（详情页用 sub 拼参数） */
  const href = React.useCallback((key: PageKey, sub?: string) => pageHref(config, key, sub), [config]);

  /**
   * 页面是否开放。
   * 留言墙有双重开关：页面管理里的 enabled + 「页面设置 → 匿名墙」的 secret_wall_enable，
   * 任意一个关掉都不该再在导航里出现（点进去只会看到「暂未开放」）。
   */
  const enabled = React.useCallback(
    (key: PageKey) => config[key]?.enabled !== false && (key !== 'bottle' || site?.features?.secretWall !== false),
    [config, site?.features?.secretWall],
  );

  /**
   * 顶部导航：优先用后台「导航栏设置」保存的自定义导航（文字/图标/URL/嵌套）；
   * 未配置过时按页面管理配置生成默认导航，并沿用旧 nav_badges 小徽标。
   */
  const nav = React.useMemo<NavItemConfig[]>(() => {
    if (Array.isArray(site?.nav)) return site.nav;
    return defaultNavConfig(config, site?.navBadges || {}, { hideBottle: site?.features?.secretWall === false });
  }, [site?.nav, site?.navBadges, site?.features?.secretWall, config]);

  return { config, home, homePath: config[home]?.path || '/', href, enabled, nav };
}

/** 当前路径命中的页面 key（用于导航高亮与禁用判断） */
export function useCurrentPage(): { key: PageKey | null; config: PageConfigMap } {
  const config = usePageConfig();
  const pathname = usePathname();
  return { key: matchPageKey(config, pathname || '/'), config };
}

/**
 * 后台保存前的前端预校验：路径唯一、格式合规。
 * 后端也会再校验一次（不能只信前端），这里只是让管理员早点看到人话提示。
 */
export function validatePageConfig(rows: { key: string; label?: string; path: string }[]): string | null {
  const seen = new Map<string, string>();
  for (const row of rows) {
    const name = row.label || row.key;
    if (!row.path.startsWith('/')) return `「${name}」的路径必须以 / 开头`;
    if (row.path.length > 1 && row.path.endsWith('/')) return `「${name}」的路径不要以 / 结尾`;
    if (/\s/.test(row.path)) return `「${name}」的路径不能包含空格`;
    if (row.path !== '/' && !/^\/[a-z0-9\-_/]+$/.test(row.path)) return `「${name}」的路径只能用小写字母、数字、- _ /`;
    if (RESERVED_PATHS.has(row.path) || [...RESERVED_PATHS].some((p) => row.path.startsWith(`${p}/`))) return `${row.path} 是系统保留路径`;
    const other = seen.get(row.path);
    if (other) return `路径 ${row.path} 被「${other}」和「${name}」同时占用`;
    seen.set(row.path, name);
  }
  return null;
}
