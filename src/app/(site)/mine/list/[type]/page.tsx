'use client';
import * as React from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { PostCard } from '@/components/post-card';
import { api } from '@/lib/client';
import { formatDate, cn } from '@/lib/utils';
import { EmptyState } from '@/components/empty-state';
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
    queryFn: async ({ pageParam }) => {
      if (type === 'history') {
        return api<{ items: any[]; nextCursor: string | null }>('/me/list/history?limit=20&cursor=' + encodeURIComponent(pageParam));
      }
      return { items: await api<any[]>('/me/list/' + type), nextCursor: null };
    },
    getNextPageParam: page => page.nextCursor,
  });
  const items = q.data?.pages.flatMap(page => page.items) || [];
  const label = TABS.find(([key]) => key === type)?.[1] || '我的';
  return (
    <div className="page-wrap max-w-3xl py-4">
      <div className="mb-3 flex items-center gap-2"><Link href="/mine" className="card-surface rounded-md p-1.5"><ArrowLeft className="size-4" /></Link><h1 className="text-lg font-bold">{label}</h1></div>
      <div className="card-surface mb-3 px-3"><div className="tab-row border-b-0">{TABS.map(([key, name]) => <Link key={key} href={`/mine/list/${key}`} className={cn('tab-item text-xs', type === key && 'tab-item-active')}>{name}</Link>)}</div></div>
      {loading || q.isLoading ? (
        type === 'reports' ? (
          <div className="space-y-2">
            {[1, 2, 3].map((i) => <div key={i} className="card-surface space-y-2 p-4"><Skeleton className="h-3 w-3/4" /><Skeleton className="h-2.5 w-32" /></div>)}
          </div>
        ) : <PostListSkeleton count={3} />
      ) : items.length ? type === 'reports' ? <div className="space-y-2">{items.map((item: any) => <div key={item.id} className="card-surface p-4"><p className="text-xs">{item.reason}：{item.detail || '无补充说明'}</p><p className="mt-1 text-[10px] text-muted-foreground">{formatDate(item.created_at)} · {item.status === 0 ? '待处理' : item.status === 1 ? '已处理' : '已驳回'}</p></div>)}</div> : <div className="space-y-3">{items.map((item) => <PostCard key={item.id} content={item} />)}</div> : <div className="card-surface"><EmptyState text="暂无内容" /></div>}
      {q.hasNextPage && (
        <button className="card-surface mt-4 w-full py-2.5 text-xs" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
          {q.isFetchingNextPage ? '加载中…' : '加载更多'}
        </button>
      )}
    </div>
  );
}