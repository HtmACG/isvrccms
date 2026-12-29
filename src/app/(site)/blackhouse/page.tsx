'use client';
import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarClock, Infinity as InfinityIcon, ShieldBan, ShieldCheck } from 'lucide-react';
import { UserAvatar } from '@/components/user-avatar';
import { EmptyState } from '@/components/empty-state';
import { api } from '@/lib/client';
import { formatDate } from '@/lib/utils';

interface BanItem {
  id: number;
  fur_id: number;
  nickname: string;
  avatar: string | null;
  ban_reason: string | null;
  banned_at: string | null;
  ban_until: string | null;
}

/** 小黑屋：公示被封禁账号（封禁原因 / 入屋时间 / 永久或限期），数据来自公开 /api/blackhouse */
export default function BlackhousePage() {
  const q = useQuery({ queryKey: ['blackhouse'], queryFn: () => api<{ items: BanItem[]; total: number }>('/blackhouse') });
  const items = q.data?.items || [];
  return (
    <div className="page-wrap py-6">
      <div className="card-surface flex items-center gap-3 p-4 sm:p-5">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-rose-50 text-rose-500 dark:bg-rose-500/10 dark:text-rose-400"><ShieldBan className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <h1 className="text-base font-semibold">小黑屋</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">违反社区规范的账号将被封禁并公示于此，封禁期间无法登录与互动。</p>
        </div>
        <span className="chip shrink-0 bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400">{q.data?.total ?? 0} 人在押</span>
      </div>

      {q.isLoading ? (
        <div className="card-surface mt-4 space-y-3 p-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <div className="skeleton size-10 shrink-0 rounded-full" />
              <div className="flex-1 space-y-1.5"><div className="skeleton h-3.5 w-32" /><div className="skeleton h-3 w-52" /></div>
              <div className="skeleton h-5 w-16 rounded-md" />
            </div>
          ))}
        </div>
      ) : items.length ? (
        <div className="card-surface mt-4 p-2 sm:p-3">
          {items.map((it) => (
            <div key={it.id} className="flex items-center gap-3 rounded-lg px-2.5 py-3 transition-colors hover:bg-muted/50 sm:px-3">
              <span className="shrink-0 grayscale"><UserAvatar user={it} size={40} /></span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm font-medium">
                  <span className="truncate">{it.nickname}</span>
                  <span className="shrink-0 text-[10px] font-normal text-muted-foreground">UID {it.fur_id}</span>
                </p>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">{it.ban_reason || '违反社区规范'}</p>
              </div>
              <div className="shrink-0 text-right">
                <span className={`chip inline-flex items-center gap-1 ${it.ban_until ? 'bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400' : 'bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400'}`}>
                  {it.ban_until ? <CalendarClock className="size-3" /> : <InfinityIcon className="size-3" />}
                  {it.ban_until ? '限期封禁' : '永久封禁'}
                </span>
                <p className="mt-1 text-[10px] text-muted-foreground">
                  {formatDate(it.banned_at)} 入屋{it.ban_until ? ` · ${formatDate(it.ban_until)} 解封` : ''}
                </p>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="card-surface mt-4"><EmptyState img="/brand/broom.png" text="小黑屋空空如也，感谢每一位文明社区成员" /></div>
      )}

      <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-[11px] text-muted-foreground">
        <ShieldCheck className="size-3.5 shrink-0" />遵守社区规范，共同维护友好创作氛围；对封禁有异议可通过页脚「联系我们」申诉。
      </p>
    </div>
  );
}