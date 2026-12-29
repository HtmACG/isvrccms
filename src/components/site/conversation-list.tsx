'use client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { UserAvatar } from '@/components/user-avatar';
import { api } from '@/lib/client';
import { cn, timeAgo } from '@/lib/utils';
import { EmptyState } from '@/components/empty-state';
import { ChatListSkeleton } from '@/components/skeletons';
import { messagePreview } from '@/components/site/message-content';

/** 会话列表共享数据源：头部消息面板与消息页共用同一份缓存与轮询口径 */
export function useConversations(enabled = true) {
  return useQuery({
    queryKey: ['conversations'],
    queryFn: () => api<any[]>('/chat/conversations'),
    enabled,
    staleTime: 10_000,
    refetchInterval: 15_000,
  });
}

/** 会话行统一渲染（含未读角标）：dense 为头部面板的紧凑样式 */
export function ConversationList({ query, onOpen, selected, dense = false, skeletonRows = 5 }: {
  query: UseQueryResult<any[]>;
  onOpen: (id: number) => void;
  selected?: number | null;
  dense?: boolean;
  skeletonRows?: number;
}) {
  if (query.isLoading) return <ChatListSkeleton rows={skeletonRows} />;
  if (!query.data?.length) return <EmptyState text="暂无私信" imgClass={dense ? 'h-12' : 'h-20'} />;
  return (
    <>
      {query.data.map((conv) => (
        <button key={conv.id} type="button" onClick={() => onOpen(conv.id)} className={cn('flex w-full items-center gap-2.5 border-b border-border/60 text-left transition-colors hover:bg-muted/60', dense ? 'px-3 py-2' : 'p-3 hover:bg-muted', selected === conv.id && 'bg-muted')}>
          <UserAvatar user={conv.other} size={dense ? 32 : 40} />
          <span className="min-w-0 flex-1">
            <span className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-1.5">
                <span className={cn('truncate', dense ? 'text-xs' : 'text-[13px]', conv.unread > 0 ? 'font-semibold' : 'font-medium')}>{conv.other?.nickname || conv.name || '会话'}</span>
                {conv.peer_title ? <em className={cn('shrink-0 rounded-sm px-1 py-[1px] text-[9px] not-italic leading-3.5', conv.peer_title === '创作者' ? 'bg-muted text-muted-foreground' : 'bg-admin-soft text-admin dark:bg-[#4f7cff]/15 dark:text-[#9cc0ff]')}>{conv.peer_title}</em> : null}
              </span>
              <span className="shrink-0 text-[10px] text-muted-foreground">{timeAgo(conv.updated_at)}</span>
            </span>
            <span className="mt-0.5 flex items-center justify-between gap-2">
              <span className={cn('truncate text-[11px]', conv.unread > 0 ? 'text-foreground' : 'text-muted-foreground')}>{conv.last_message ? messagePreview(conv.last_message.content) : '暂无消息'}</span>
              {conv.unread > 0 ? <span className="stat-num grid min-w-3.5 shrink-0 place-items-center rounded-full bg-primary px-0.5 text-[8px] leading-3.5 text-white">{conv.unread > 99 ? '99+' : conv.unread}</span> : null}
            </span>
          </span>
        </button>
      ))}
    </>
  );
}