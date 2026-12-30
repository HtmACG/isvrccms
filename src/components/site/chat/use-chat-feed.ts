import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, patch } from '@/lib/client';
import { normalizeMsg, type Conv, type Msg } from './shared';

type Summary = { id: number; visible_id: number | null; unread: number };

export function useConversations(userId: number, active: boolean) {
  const client = useQueryClient();
  const key = ['chat', 'conversations', userId];
  const list = useQuery({
    queryKey: key, enabled: !!userId && active, staleTime: 0, gcTime: 0, retry: false,
    refetchInterval: active ? 4000 : false,
    refetchOnWindowFocus: 'always',
    queryFn: async ({ signal, queryKey }) => {
      const state = client.getQueryState<Conv[]>(queryKey);
      const previous = state?.data;
      if (previous && !state.isInvalidated) {
        const rows = await api<Summary[]>('/chat/conversations?summary=1', { signal });
        if (rows.length === previous.length && rows.every((row, i) => {
          const c = previous[i];
          return c.id === row.id && (c.last_message?.id ?? null) === row.visible_id && c.unread === row.unread;
        })) return previous;
      }
      return api<Conv[]>('/chat/conversations', { signal });
    },
  });

  React.useEffect(() => {
    if (!list.data) return;
    const unread = list.data.reduce((sum, c) => sum + Number(c.unread || 0), 0);
    client.setQueryData(['chat', 'unread', userId], { unread });
  }, [list.data, client, userId]);

  return { list, reload: () => client.invalidateQueries({ queryKey: key }) };
}

type History = { items: Msg[]; earlier: boolean; cursor: number };
function mergeMessages(prev: Msg[], rows: Msg[]) {
  const byId = new Map(prev.map(m => [m.id, m]));
  for (const row of rows) byId.set(row.id, normalizeMsg(row));
  return [...byId.values()].sort((a,b) => a.id - b.id);
}

export function useChatHistory(userId: number, conv: Conv | null, visible: boolean, checkedAt: number) {
  const id = Number(conv?.id || 0);
  const client = useQueryClient();
  const key = ['chat', 'messages', userId, id];
  const endpoint = '/chat/messages?conversationId=' + id;
  const history = useQuery({
    queryKey: key, enabled: !!id && visible, retry: false, gcTime: 0, staleTime: Infinity,
    queryFn: async ({ signal }): Promise<History> => {
      const rows = await api<Msg[]>(endpoint, { signal });
      return { items: rows.map(normalizeMsg), earlier: rows.length === 50, cursor: rows.at(-1)?.id ?? 0 };
    },
  });
  const [paging, setPaging] = React.useState(false);
  const earlier = async () => {
    const first = history.data?.items[0];
    if (!first || paging) return;
    setPaging(true);
    try {
      const rows = await api<Msg[]>(endpoint + '&before=' + first.id);
      client.setQueryData<History>(key, prev => prev?.items[0]?.id === first.id
        ? { ...prev, items: mergeMessages(prev.items, rows), earlier: rows.length === 50 } : prev);
    } finally { setPaging(false); }
  };

  // 游标只随连续拉取的结果前进，避免自己发送时跳过同时到达的对方消息。
  const cursor = history.data?.cursor;
  const latest = Number(conv?.last_message?.id || 0);
  // 同一游标的慢请求不随下一次会话轮询取消，断网重试也复用该游标。
  const delta = useQuery({
    queryKey: [...key, 'after', cursor],
    enabled: visible && !!id && cursor != null && latest > cursor,
    gcTime: 0, retry: false, refetchInterval: 4000,
    queryFn: ({ signal }) => api<Msg[]>(endpoint + '&after=' + cursor, { signal }),
  });
  React.useEffect(() => {
    if (!visible || !id || cursor == null || latest === cursor) return;
    if (latest < cursor) {
      if (history.dataUpdatedAt >= checkedAt) return;
      // 末条被撤回或删除，保留之前已翻到的历史。
      client.setQueryData<History>(['chat','messages',userId,id], prev => prev && {
        ...prev, cursor: latest, items: prev.items.filter(m => m.id <= latest),
      });
      return;
    }
    const rows = delta.data;
    if (!rows?.length) return;
    client.setQueryData<History>(['chat','messages',userId,id], prev => prev?.cursor === cursor ? {
      ...prev, items: mergeMessages(prev.items, rows), cursor: rows.at(-1)!.id,
    } : prev);
  }, [checkedAt, client, cursor, delta.data, history.dataUpdatedAt, id, latest, userId, visible]);

  const messages = history.data?.items ?? [];
  const last = messages.at(-1)?.id;
  const [atEnd, setAtEnd] = React.useState(false);
  React.useEffect(() => {
    if (!visible || !atEnd || !last || !conv?.unread || last !== latest || cursor !== latest) return;
    const confirm = () => {
      if (document.visibilityState !== 'visible') return;
      void patch('/chat/messages',{conversationId:id, messageId:last}).then(() => {
        void client.invalidateQueries({ queryKey: ['chat','conversations',userId] });
        void client.invalidateQueries({ queryKey: ['notifications'] });
        void client.invalidateQueries({ queryKey: ['notice-feed',userId] });
      }).catch(() => {});
    };
    const frame = requestAnimationFrame(confirm);
    document.addEventListener('visibilitychange', confirm);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', confirm);
    };
  }, [atEnd, visible, id, last, latest, cursor, conv?.unread, client, userId, checkedAt]);

  const change = (update: (items: Msg[]) => Msg[]) =>
    client.setQueryData<History>(key, prev => prev && { ...prev, items: update(prev.items) });
  return {
    messages, change, append: (m: Msg) => change(items => mergeMessages(items,[m])),
    earlier: history.data?.earlier ? earlier : undefined, paging, setAtEnd,
    loading: history.isPending, failed: history.isError, retry: history.refetch,
  };
}
