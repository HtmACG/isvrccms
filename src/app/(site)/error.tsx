'use client';
import * as React from 'react';
import Link from 'next/link';

/** 站点路由级错误兜底：看板娘维护插画 + 重试/返回首页 */
export default function SiteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  React.useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="page-wrap grid min-h-[60dvh] place-items-center py-16 text-center">
      <div>
        <img src="/brand/maintenance.png" alt="" className="mx-auto h-40 w-auto" />
        <h1 className="mt-4 text-lg font-bold">页面出了点小问题</h1>
        <p className="mt-1 text-xs text-muted-foreground">看板娘正在紧急抢修，请稍后重试</p>
        <div className="mt-5 flex items-center justify-center gap-3">
          <button onClick={() => reset()} className="rounded-md bg-primary px-4 py-2 text-xs font-medium text-white">重新加载</button>
          <Link href="/" className="rounded-md border border-border px-4 py-2 text-xs text-muted-foreground hover:text-foreground">返回首页</Link>
        </div>
      </div>
    </div>
  );
}