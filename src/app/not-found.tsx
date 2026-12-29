import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="grid min-h-[70dvh] place-items-center px-4">
      <div className="text-center">
        <img src="/brand/lost.png" alt="" className="mx-auto h-52 w-auto" />
        <p className="stat-num mt-3 text-[10px] tracking-[0.2em] text-muted-foreground">ERROR 404 · NOT FOUND</p>
        <h1 className="mt-1 text-lg font-bold">页面不存在</h1>
        <p className="mt-1 text-xs text-muted-foreground">你访问的内容可能已被删除或链接有误</p>
        <div className="mt-5 flex items-center justify-center gap-2">
          <Link href="/" className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm text-white">返回首页</Link>
          <Link href="/search" className="inline-flex h-9 items-center rounded-md border border-border bg-card px-4 text-sm">去搜索</Link>
        </div>
      </div>
    </div>
  );
}