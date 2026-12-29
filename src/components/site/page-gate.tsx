'use client';
import * as React from 'react';
import Link from 'next/link';
import { usePages, useCurrentPage } from '@/components/use-pages';
import { PAGE_META } from '@/lib/pages';

/**
 * 页面关闭拦截。
 *
 * 后台「页面管理」关掉某个页面后，导航里不再出现它，但直接输地址 / 老链接 / 搜索引擎索引
 * 仍然能进来。这里在渲染层兜一层「该页面暂未开放」，并把访客引回站点首页。
 *
 * 为什么不做 302 或 404：
 * - 302 到首页会让用户以为页面还在，而且前端导航时地址栏来回跳不自然；
 * - 404 太伤，页面只是被管理员临时关掉，不是不存在；
 * - 就地显示提示页，地址保留，管理员重新打开后刷新即恢复。
 */
export function PageGate({ children }: { children: React.ReactNode }) {
  const pages = usePages();
  const { key } = useCurrentPage();

  // 不拦截当前首页本身：首页被设成图文之后，图文页面的 enabled 对它不再生效
  if (!key || key === pages.home) return <>{children}</>;
  // 首页是系统入口，禁用配置不生效
  const meta = PAGE_META.find((m) => m.key === key);
  if (!meta || meta.key === 'home') return <>{children}</>;

  const item = pages.config[key];
  const off = item && item.enabled === false;
  const moduleOff = key === 'bottle' && pages.enabled('bottle') === false;
  if (!off && !moduleOff) return <>{children}</>;

  const label = meta.label.replace(/（.*）$/, '');
  return (
    <div className="page-wrap flex min-h-[60dvh] items-center justify-center py-10">
      <div className="max-w-md rounded-xl border border-border bg-card p-8 text-center shadow-sm">
        <img src="/brand/maintenance.png" alt="" className="mx-auto h-28 w-auto" />
        <h1 className="mt-4 text-lg font-bold">「{label}」暂未开放</h1>
        <p className="mt-2 text-xs leading-6 text-muted-foreground">
          管理员已关闭这个页面。你可以先逛逛其他内容，稍后再来看看。
        </p>
        <div className="mt-5 flex items-center justify-center gap-2">
          <Link href={pages.homePath} className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-xs font-medium text-white hover:bg-primary-deep">
            返回首页
          </Link>
          <Link href={pages.href('search')} className="inline-flex h-9 items-center rounded-md border border-border px-4 text-xs hover:bg-muted">
            去搜索
          </Link>
        </div>
      </div>
    </div>
  );
}
