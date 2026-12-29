'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { api, ApiError } from '@/lib/client';
import { loginDetailRows, loginPayload } from '@/components/site/notice-groups';

export default function LoginNoticePage() {
  const { id } = useParams<{ id: string }>();
  const { user, loading } = useAuth();
  const q = useQuery({
    queryKey: ['login-notice', user?.id, id],
    enabled: !!user,
    gcTime: 0,
    queryFn: ({ signal }) => api<{ category: string; content: string; created_at: string }>(
      '/notifications/' + encodeURIComponent(id), { signal }),
  });
  const detail = loginPayload(q.data);
  const unavailable = q.error instanceof ApiError && [403, 404].includes(q.error.status);
  return (
    <div className="page-wrap max-w-2xl py-4">
      <div className="mb-2 flex items-center gap-2">
        <Link href="/settings" aria-label="返回设置" className="grid size-11 place-items-center"><ArrowLeft className="size-5" /></Link>
        <h1 className="text-base font-semibold">登录操作通知</h1>
      </div>
      <div className="card-surface p-4 text-sm">
        {loading || q.isLoading ? <div aria-busy="true" className="h-24" /> :
          !user ? '请先登录' :
          q.isError && !unavailable ? <button className="min-h-11 text-primary" onClick={() => void q.refetch()}>加载失败，点击重试</button> :
          !detail || !q.data ? '通知不可用' : (
            <>
              <dl className="grid grid-cols-[5em_minmax(0,1fr)] gap-x-3 gap-y-3 leading-6">
                {loginDetailRows(detail, q.data.created_at).map(row => (
                  <div className="contents" key={row.label}>
                    <dt className="text-muted-foreground">{row.label}</dt>
                    <dd className="wrap-anywhere">{row.value}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-4 text-xs leading-5 text-muted-foreground">{detail.text || '如非本人操作，请立即修改密码并联系管理员。'}</p>
            </>
          )}
      </div>
    </div>
  );
}
