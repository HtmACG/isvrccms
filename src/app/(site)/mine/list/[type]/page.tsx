'use client';
import * as React from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { DraftRow } from '@/components/manuscript';
import { PostCard } from '@/components/post-card';
import { api } from '@/lib/client';
import { formatDate, cn } from '@/lib/utils';
import { EmptyState, ListMore, ListRetry } from '@/components/empty-state';
import { PostListSkeleton } from '@/components/skeletons';
import { Skeleton } from '@/components/ui/skeleton';

const TABS = [['favorites', '我的收藏'], ['likes', '我的喜欢'], ['history', '浏览历史'], ['drafts', '我的草稿'], ['reports', '我的举报']];
export default function MineListPage() {
  const { type } = useParams<{ type: string }>();
  const { user, loading } = useAuth();
  const router = useRouter();
  React.useEffect(() => { if (!loading && !user) router.replace(`/login?next=/mine/list/${type}`); }, [loading, user, router, type]);
  const q = useInfiniteQuery({
    queryKey: ['me-list', type, user?.id],
    enabled: Boolean(user),
    initialPageParam: '',
    queryFn: async ({ pageParam, signal }) => {
      if (['history', 'likes', 'favorites'].includes(type)) {
        return api<{ items: any[]; nextCursor: string | null }>('/me/list/' + type + '?limit=20&cursor=' + encodeURIComponent(pageParam), { signal });
      }
      return { items: await api<any[]>('/me/list/' + type, { signal }), nextCursor: null };
    },
    getNextPageParam: page => page.nextCursor,
  });
  const items = q.data?.pages.flatMap(page => page.items) || [];
  const label = TABS.find(([key]) => key === type)?.[1] || '我的';
  return (
    <div className="page-wrap max-w-3xl py-4 max-md:py-2">
      <div className="mb-2 flex items-center gap-1"><Link href="/mine" aria-label="返回我的" className="grid size-11 place-items-center rounded-md text-secondary-foreground hover:bg-muted"><ArrowLeft className="size-5" /></Link><h1 className="text-base font-semibold">{label}</h1></div>
      <div className="card-surface mb-3 px-3 max-md:px-1">
        <div className="tab-row border-b-0 max-md:gap-0">
          {TABS.map(([key, name]) => (
            <Link key={key} href={`/mine/list/${key}`} aria-current={type === key ? 'page' : undefined} aria-label={name}
              className={cn('tab-item inline-flex min-h-11 items-center justify-center text-sm max-md:flex-1 max-md:text-center', type === key && 'tab-item-active')}>
              <span className="md:hidden">{name.slice(2)}</span><span className="max-md:hidden">{name}</span>
            </Link>
          ))}
        </div>
      </div>
      {loading || !user || q.isLoading ? (
        type === 'reports' ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => <div key={i} className="card-surface space-y-2 p-4"><Skeleton className="h-3 w-3/4" /><Skeleton className="h-2.5 w-32" /></div>)}
          </div>
        ) : <PostListSkeleton count={3} />
      ) : q.isError && !q.data ? (
        <ListRetry retry={() => void q.refetch()} />
      ) : !items.length ? (
        <div className="card-surface"><EmptyState text="暂无内容" /></div>
      ) : type === 'drafts' ? (
        <div className="card-surface divide-y divide-border px-4 py-3">
          {items.map(item => <DraftRow key={item.id} item={item} />)}
        </div>
      ) : type === 'reports' ? (
        <div className="space-y-2">{items.map(item => (
          <div key={item.id} className="card-surface wrap-anywhere p-4">
            <p className="text-xs">{item.reason}：{item.detail || '无补充说明'}</p>
            <p className="mt-1 text-xs text-muted-foreground">{formatDate(item.created_at)} · {item.status === 0 ? '待处理' : item.status === 1 ? '已处理' : '已驳回'}</p>
          </div>
        ))}</div>
      ) : (
        <div className="space-y-3">{items.map(item => <PostCard key={item.id} content={item} />)}</div>
      )}
      <ListMore query={q} />
    </div>
  );
}