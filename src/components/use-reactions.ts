'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { toast } from 'sonner';
import { post } from '@/lib/client';
import type { Content } from '@/lib/types';

// 每次操作只回滚自己负责的字段，点赞和收藏可以同时进行。
export function useReactions(content: Content | null, update: (patch: Partial<Content>) => void) {
  const cache = useQueryClient();
  const pending = useRef(new Set<string>());
  return async (action: 'like' | 'favorite') => {
    if (!content) return;
    const key = content.id + ':' + action;
    if (pending.current.has(key)) return;
    pending.current.add(key);
    const like = action === 'like';
    const was = !!(like ? content.liked : content.favorited);
    const count = like ? content.like_count : content.favorite_count;
    const apply = (active: boolean, total: number) => update(like
      ? { liked: active, like_count: total }
      : { favorited: active, favorite_count: total });
    apply(!was, Math.max(0, count + (was ? -1 : 1)));
    try {
      const data = await post<{ liked?: boolean; favorited?: boolean; count: number }>(
        '/interactions', { action, targetId: content.id, active: !was });
      apply(Boolean(like ? data.liked : data.favorited), data.count);
      void cache.invalidateQueries({ queryKey: ['me-list', like ? 'likes' : 'favorites'] });
      void cache.invalidateQueries({ queryKey: ['profile'] });
    } catch (error) {
      apply(was, count);
      toast.error((error as Error).message);
    } finally { pending.current.delete(key); }
  };
}

export function useFollow() {
  const cache = useQueryClient();
  const pending = useRef(new Set<string>());
  return async (targetType: 'board' | 'user', targetId: number, active: boolean,
    apply: (active: boolean, count?: number) => void) => {
    const key = targetType + ':' + targetId;
    if (pending.current.has(key)) return;
    pending.current.add(key);
    apply(active);
    try {
      const result = await post<{ followed: boolean; count: number }>('/interactions', {
        action: 'follow', targetType, targetId, active,
      });
      apply(result.followed, result.count);
      if (targetType === 'user') {
        void cache.invalidateQueries({ queryKey: ['me-relations'] });
        void cache.invalidateQueries({ queryKey: ['auth'], refetchType: 'none' });
      }
    } catch (error) {
      apply(!active);
      toast.error((error as Error).message);
    } finally { pending.current.delete(key); }
  };
}
