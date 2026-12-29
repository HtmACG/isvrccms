'use client';
import Link from 'next/link';
import { useLoginDialog } from '@/components/site/login-dialog';

export default function ForbiddenPage() {
  const { openLogin } = useLoginDialog();
  return (
    <div className="page-wrap flex min-h-[60dvh] items-center justify-center py-10">
      <div className="text-center">
        <img src="/brand/small/stickers/guard.webp" alt="" className="mx-auto h-44 w-auto" />
        <p className="stat-num mt-3 text-[10px] tracking-[0.2em] text-muted-foreground">ERROR 403 · FORBIDDEN</p>
        <h1 className="mt-1 text-lg font-bold">没有访问权限</h1>
        <p className="mt-1 text-xs text-muted-foreground">你暂时无法访问该页面，请确认账号权限或返回首页。</p>
        <div className="mt-5 flex items-center justify-center gap-2">
          <Link href="/" className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm text-white">返回首页</Link>
          <button type="button" onClick={() => openLogin()} className="inline-flex h-9 items-center rounded-md border border-border bg-card px-4 text-sm">切换账号</button>
        </div>
      </div>
    </div>
  );
}