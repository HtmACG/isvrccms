'use client';
import * as React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, MonitorSmartphone } from 'lucide-react';
import { api } from '@/lib/client';
import { formatDate } from '@/lib/utils';
import { loginGeoRows, type LoginPayload } from '@/components/site/notice-groups';

export default function LoginNoticePage() {
  const { id } = useParams<{ id: string }>();
  const [item, setItem] = React.useState<any>(null);
  const [loading, setLoading] = React.useState(true);
  React.useEffect(() => {
    api<{ items: any[] }>('/notifications').then((data) => setItem(data.items.find((x) => String(x.id) === id) || null)).catch(() => {}).finally(() => setLoading(false));
  }, [id]);
  let detail: LoginPayload = {};
  try { detail = item?.content ? JSON.parse(item.content) : {}; } catch {}
  return (
    <div className="page-wrap max-w-2xl py-4">
      <div className="mb-3 flex items-center gap-2"><Link href="/settings" className="card-surface rounded-md p-1.5"><ArrowLeft className="size-4" /></Link><h1 className="text-lg font-bold">登录操作通知</h1></div>
      <div className="card-surface p-5">
        <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-md bg-muted text-muted-foreground"><MonitorSmartphone className="size-5" /></span><div><p className="text-sm font-medium">{loading ? '加载中...' : item?.title || '登录记录'}</p><p className="text-[10px] text-muted-foreground">{item ? formatDate(item.created_at) : ''}</p></div></div>
        <dl className="mt-4 space-y-2 rounded-lg bg-muted p-4 text-xs leading-6">
          <div className="flex gap-2"><dt className="w-20 shrink-0 text-muted-foreground">设备/平台</dt><dd className="min-w-0 flex-1 break-words">{detail.device || '未知设备'}</dd></div>
          <div className="flex gap-2"><dt className="w-20 shrink-0 text-muted-foreground">登录方式</dt><dd className="min-w-0 flex-1 break-words">{detail.method || '密码登录'}</dd></div>
          {loginGeoRows(detail).map((row) => (
            <div key={row.label} className="flex gap-2"><dt className="w-20 shrink-0 text-muted-foreground">{row.label}</dt><dd className="min-w-0 flex-1 break-words">{row.value}</dd></div>
          ))}
          <div className="flex gap-2"><dt className="w-20 shrink-0 text-muted-foreground">登录时间</dt><dd className="min-w-0 flex-1 break-words">{detail.time || (item ? formatDate(item.created_at) : '')}</dd></div>
          {detail.text ? <div className="flex gap-2 pt-1 text-muted-foreground"><dt className="w-20 shrink-0">附言</dt><dd className="min-w-0 flex-1 break-words">{detail.text}</dd></div> : null}
        </dl>
        <p className="mt-4 text-[11px] leading-5 text-muted-foreground">如非本人操作，请立即修改密码并联系管理员。</p>
      </div>
    </div>
  );
}
