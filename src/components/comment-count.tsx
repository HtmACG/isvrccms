'use client';

import { skipToken, useQuery } from '@tanstack/react-query';
import { useAuth } from './auth-provider';
import { formatCount } from '@/lib/utils';
import type { Content } from '@/lib/types';

// 只订阅评论区确认过的总数。卡片本身不发请求。
export function useCommentCount(item: Pick<Content, 'id' | 'comment_count'> | null) {
  const { user } = useAuth();
  const count = useQuery<number>({ queryKey: ['comment-count', item?.id, user?.id], queryFn: skipToken });
  return count.data ?? item?.comment_count ?? 0;
}

export function CommentCount({ item }: { item: Pick<Content, 'id' | 'comment_count'> }) {
  return <>{formatCount(useCommentCount(item))}</>;
}
