'use client';
import * as React from 'react';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { api } from '@/lib/client';
import type { User } from '@/lib/types';
import { UserAvatar } from '@/components/user-avatar';
import { cn } from '@/lib/utils';

export const memberQuery = (userId: number) => queryOptions({
  queryKey: ['me-relations', userId],
  queryFn: ({ signal }) => api<{ following: User[]; followers: User[] }>('/me/relations', { signal }),
  staleTime: 60_000,
});

/** 评论 @ 选择面板：关注 / 粉丝两个分组，支持昵称过滤；输入 @ 触发时随输入实时过滤 */
export function MentionPicker({ userId, onPick, onClose, place = 'up', query = '' }: { userId: number; onPick: (u: User) => void; onClose: () => void; place?: 'up' | 'down'; query?: string }) {
  const [tab, setTab] = React.useState<'following' | 'followers'>('following');
  const [kw, setKw] = React.useState(query);
  const ref = React.useRef<HTMLDivElement>(null);
  const [closing, setClosing] = React.useState(false);
  const requestClose = React.useCallback(() => { setClosing(true); window.setTimeout(onClose, 150); }, [onClose]);
  React.useEffect(() => { setKw(query); }, [query]);
  React.useEffect(() => {
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) requestClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') requestClose(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [requestClose]);
  const q = useQuery(memberQuery(userId));
  const all = q.data?.[tab] || [];
  const list = kw.trim() ? all.filter((u) => u.nickname.toLowerCase().includes(kw.trim().toLowerCase())) : all;
  return (
    <div ref={ref} role="dialog" aria-label="选择要@的成员" data-state={closing ? 'closed' : 'open'} className={cn('pop-anim absolute left-0 z-20 w-[280px] overflow-hidden rounded-xl border border-border bg-card shadow-pop', place === 'up' ? 'bottom-full mb-2' : 'top-full mt-2')}>
      <div className="flex items-center justify-between px-3 pb-2 pt-2.5">
        <div className="inline-flex rounded-full bg-muted p-0.5">
          {([['following', '关注'], ['followers', '粉丝']] as const).map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} className={cn('rounded-full px-3 py-1 text-xs transition-colors', tab === k ? 'bg-card font-medium text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
              {label}<span className="stat-num ml-1 text-[9px] opacity-60">{q.data?.[k]?.length ?? 0}</span>
            </button>
          ))}
        </div>
        <span className="text-[9px] text-muted-foreground/70">选择后插入 @昵称</span>
      </div>
      <div className="px-3 pb-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3 -translate-y-1/2 text-muted-foreground" />
          <input value={kw} onChange={(e) => setKw(e.target.value)} placeholder="搜索昵称" className="h-7 w-full rounded-md border border-border bg-muted/50 pl-7 pr-2 text-xs outline-none focus:border-primary/40 focus:bg-card" />
        </div>
      </div>
      <div className="max-h-[236px] overflow-y-auto border-t border-border/60 p-1.5">
        {q.isLoading ? (
          <div className="space-y-2 p-1.5">{[1, 2, 3].map((i) => <div key={i} className="flex items-center gap-2"><div className="skeleton size-7 rounded-full" /><div className="skeleton h-3 w-24 rounded-sm" /></div>)}</div>
        ) : q.isError && !q.data ? (
          <button type="button" className="w-full py-3 text-sm text-primary" onClick={() => void q.refetch()}>重新加载</button>
        ) : list.length ? list.map((u) => (
          <button key={u.id} onClick={() => onPick(u)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-accent">
            <UserAvatar user={u} size={28} badges />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1">
                <span className="truncate text-xs font-medium">{u.nickname}</span>
              </span>
            </span>
            <span className="stat-num shrink-0 text-[9px] text-muted-foreground/70">UID {u.fur_id}</span>
          </button>
        )) : (
          <div className="py-6 text-center"><img src={kw.trim() ? '/brand/small/stickers/yiwen.webp' : tab === 'following' ? '/brand/welcome.png' : '/brand/small/stickers/ku.webp'} alt="" className="mx-auto mb-1.5 h-14 w-auto" /><p className="text-xs text-muted-foreground/70">{kw.trim() ? '没有匹配的成员' : tab === 'following' ? '还没有关注的人，去发现一些创作者吧' : '还没有粉丝，多发内容试试'}</p></div>
        )}
      </div>
    </div>
  );
}