'use client';
import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { api } from '@/lib/client';
import { formatDate } from '@/lib/utils';
import { EmptyState } from '@/components/empty-state';
import { Skeleton } from '@/components/ui/skeleton';

export default function ReportsPage() {
  const { user, loading } = useAuth();
  const q = useQuery({ queryKey: ['my-reports', user?.id], queryFn: () => api<any[]>('/me/list/reports'), enabled: Boolean(user) });
  return (
    <div className="page-wrap max-w-2xl py-4">
      <div className="mb-3 flex items-center gap-2"><Link href="/settings" className="card-surface rounded-md p-1.5"><ArrowLeft className="size-4" /></Link><h1 className="text-lg font-bold">我的举报</h1></div>
      <div className="space-y-2">
        {loading || q.isLoading ? (
          [1, 2, 3].map((i) => <div key={i} className="card-surface space-y-2 p-4"><Skeleton className="h-3 w-1/3" /><Skeleton className="h-3 w-full" /><Skeleton className="h-2.5 w-32" /></div>)
        ) : q.data?.length ? q.data.map((item) => <div key={item.id} className="card-surface p-4"><div className="flex items-center justify-between"><span className="text-xs font-medium">{item.reason}</span><span className={`rounded px-1.5 py-0.5 text-[10px] ${item.status === 0 ? 'bg-amber-50 text-amber-600' : 'bg-emerald-50 text-emerald-600'}`}>{item.status === 0 ? '待处理' : '已处理'}</span></div><p className="mt-1 text-xs text-muted-foreground">{item.detail || '无补充说明'}</p><p className="mt-2 text-[10px] text-muted-foreground">{formatDate(item.created_at)}</p></div>) : <div className="card-surface"><EmptyState text="暂无举报记录" /></div>}
      </div>
    </div>
  );
}
