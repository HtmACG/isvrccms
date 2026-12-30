'use client';
import { createContext, createElement, useContext, useMemo, type ReactNode } from 'react';
import type { Notice } from './site/chat/shared';
import { useQuery, type QueryClient, type InfiniteData } from '@tanstack/react-query';
import { useAuth } from '@/components/auth-provider';
import { api } from '@/lib/client';

/**
 * 消息中心与私信合并后的统一未读口径：
 * - summary：互动/系统通知未读（/notifications?summary=1）
 * - dm：私信未读（/chat/unread）
 * - total：头部「消息」入口与移动端底栏共用的合并徽标
 *
 * queryKey 与全站既有失效逻辑兼容：['notifications'] 前缀失效会连带通知未读；
 * 聊天页确认已读后刷新私信角标。
 */
function useNotificationCounts() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['notifications', 'unread', user?.id],
    queryFn: ({ signal }) => api<Summary>('/notifications?summary=1', { signal }),
    enabled: Boolean(user),
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

type Summary = { unread: number; byCategory?: Record<string, number> };
const UnreadContext = createContext<{ total: number; summary?: Summary }>({ total: 0 });
export const useMessageUnread = () => useContext(UnreadContext);

// 全站只维护一组计时器，抽屉、私信弹窗和底栏共享读数。
export function UnreadProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const notify = useNotificationCounts();
  const dm = useQuery({
    queryKey: ['chat', 'unread', user?.id],
    queryFn: ({ signal }) => api<{ unread: number }>('/chat/unread', { signal }),
    enabled: Boolean(user),
    staleTime: 15_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  // 同一条私信还会生成提醒，入口只按私信正文计一次。通知页仍保留提醒记录。
  const n = Math.max(0, (notify.data?.unread || 0) - (notify.data?.byCategory?.message || 0));
  const d = dm.data?.unread || 0;
  const value = useMemo(() => ({ total: n + d, summary: notify.data }), [n, d, notify.data]);
  return createElement(UnreadContext.Provider, { value }, children);
}

export type NoticePage = { items: Notice[]; next: string | null };
type NoticeChange = { id: number } | { remove: number } | { cats: string[] };

// 顶栏、对话框和消息页共用。只在服务器确认之后更新已加载的各分类，保留翻页位置。
export function updateNoticeCache(qc: QueryClient, userId: number, change: NoticeChange) {
  const queryKey = ['notice-feed', userId];
  const update = (items: Notice[]) => {
    if ('remove' in change) return items.filter(n => n.id !== change.remove);
    return items.map(n => {
      const match = 'id' in change ? n.id === change.id : !change.cats.length || change.cats.includes(n.category);
      return match ? { ...n, is_read: 1 } : n;
    });
  };
  qc.setQueriesData<InfiniteData<NoticePage>>({ queryKey }, data => data && ({
    ...data,
    pages: data.pages.map(page => ({ ...page, items: update(page.items) })),
  }));
  // 首次请求或续页还在进行时，旧响应不能覆盖已确认的更改。
  if (qc.isFetching({ queryKey })) {
    void qc.cancelQueries({ queryKey }, { revert: false }).then(() => qc.invalidateQueries({ queryKey }));
  }
  void qc.invalidateQueries({ queryKey: ['notifications'] });
}
