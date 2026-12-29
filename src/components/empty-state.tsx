import Link from 'next/link';
import { ApiError } from '@/lib/client';
import { cn } from '@/lib/utils';

/** Shared empty state with the site mascot illustration instead of bare text. */
export function EmptyState({ text, className, imgClass, img }: { text: string; className?: string; imgClass?: string; img?: string }) {
  return (
    <div className={cn('py-10 text-center', className)}>
      <img src={img || '/brand/empty.png'} alt="" className={cn('mx-auto h-24 w-auto', imgClass)} />
      <p className="mt-2 text-xs text-muted-foreground">{text}</p>
    </div>
  );
}

export function ListRetry({ retry }: { retry: () => void }) {
  return (
    <div className="card-surface py-8 text-center" role="status">
      <p className="text-sm text-muted-foreground">加载失败，请稍后重试</p>
      <button type="button" className="mt-1 min-h-11 px-4 text-sm font-medium text-primary-ink hover:underline" onClick={retry}>重新加载</button>
    </div>
  );
}

export function ListMore({ query }: { query: {
  hasNextPage: boolean; isFetching: boolean; isFetchNextPageError: boolean; fetchNextPage: () => unknown;
} }) {
  if (!query.hasNextPage) return null;
  return (
    <button type="button" className="card-surface mt-4 min-h-11 w-full py-2.5 text-sm text-secondary-foreground hover:text-primary"
      disabled={query.isFetching} onClick={() => void query.fetchNextPage()}>
      {query.isFetching ? '加载中…' : query.isFetchNextPageError ? '加载失败，点击重试' : '加载更多'}
    </button>
  );
}

export function ListEnd() {
  return (
    <p className="flex items-center justify-center gap-2 py-6 text-center text-xs text-muted-foreground">
      已显示全部内容
    </p>
  );
}

// 404 同时用于不存在和不可见的内容，避免公开私密内容的存在。
export function DetailError({ error, retry, login, compact = false }: {
  error: unknown; retry: () => void; login: () => void; compact?: boolean;
}) {
  const status = error instanceof ApiError ? error.status : 0;
  const unavailable = status === 404 || status === 410;
  const denied = status === 403;
  const signIn = status === 401;
  const action = 'mt-3 inline-flex min-h-11 items-center px-4 text-sm font-medium text-primary-ink hover:underline';
  return (
    <div role="status" className={cn('flex flex-col items-center justify-center text-center', compact ? 'col-span-2 flex-1' : 'page-wrap py-16')}>
      {!compact && <img src="/brand/lost.png" alt="" className="mb-4 h-28 w-auto" />}
      <p className="text-base font-medium">{unavailable ? '内容不可用' : denied ? '暂无查看权限' : signIn ? '请先登录' : '内容暂时无法加载'}</p>
      {unavailable || denied ? (
        !compact && <Link href="/" className={action}>返回首页</Link>
      ) : (
        <button className={action} onClick={signIn ? login : retry}>{signIn ? '登录' : '重新加载'}</button>
      )}
    </div>
  );
}
