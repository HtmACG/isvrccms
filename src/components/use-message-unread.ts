'use client';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/components/auth-provider';
import { api } from '@/lib/client';

/**
 * 消息中心与私信合并后的统一未读口径：
 * - notify：互动/系统通知未读（/notifications?unread=1）
 * - dm：私信未读（/chat/unread）
 * - total：头部「消息」入口与移动端底栏共用的合并徽标
 *
 * queryKey 与全站既有失效逻辑兼容：['notifications'] 前缀失效会连带通知未读；
 * 私信已读位置由 /chat/messages GET 推进，聊天页加载消息后失效 ['chat','unread']。
 */
export function useMessageUnread() {
  const { user } = useAuth();
  const notify = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: () => api<{ unread: number }>('/notifications?unread=1'),
    enabled: Boolean(user),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  const dm = useQuery({
    queryKey: ['chat', 'unread'],
    queryFn: () => api<{ unread: number }>('/chat/unread'),
    enabled: Boolean(user),
    staleTime: 15_000,
    refetchInterval: 60_000,
  });
  const n = notify.data?.unread || 0;
  const d = dm.data?.unread || 0;
  return { notify: n, dm: d, total: n + d };
}