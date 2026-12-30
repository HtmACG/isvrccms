'use client';
import * as React from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, Settings, UserPlus, UserCheck } from 'lucide-react';
import { useFollow } from '@/components/use-reactions';
import { useAuth } from '@/components/auth-provider';
import { ProfileRelations } from '@/components/profile-relations';
import { UserAvatar } from '@/components/user-avatar';
import { contentHref, PostCard } from '@/components/post-card';
import { WorkGrid } from '@/components/work-grid';
import { ArticleList } from '@/components/article-list';
import { Button } from '@/components/ui/button';
import { api, ApiError } from '@/lib/client';
import type { Content, User } from '@/lib/types';
import { cn, formatCount, formatDate } from '@/lib/utils';
import { EmptyState, ListMore, ListRetry } from '@/components/empty-state';
import { useSettingsDialog } from '@/components/site/settings-dialog';
import { useLoginDialog } from '@/components/site/login-dialog';
import { useMessageDialog } from '@/components/site/message-dialog';
import { PostListSkeleton, ProfilePageSkeleton } from '@/components/skeletons';
import { MEDIA_WIDTHS, thumbSrcSet } from '@/lib/thumb';

const labels = { posts: '发布', works: '图文', articles: '文章', replies: '回复', liked: '喜欢', favorites: '收藏' };
type Tab = keyof typeof labels;
interface ProfileData { user: User; isSelf: boolean; counts: Record<Tab, number | null> }
interface Reply { id: number; content: string; content_id: number; content_type: Content['type']; content_title: string; slug: string; created_at: string }
interface Page { items: Content[] | Reply[]; nextCursor: string | null }

export default function ProfilePage() {
  const { furId } = useParams<{ furId: string }>();
  const { user: me, loading } = useAuth();
  const router = useRouter();
  const { openSettings } = useSettingsDialog();
  const { openLogin } = useLoginDialog();
  const { open: openMessageDialog } = useMessageDialog();
  const [selected, setTab] = React.useState<Tab>('posts');
  const cache = useQueryClient();
  const toggleFollow = useFollow();
  const queryKey = ['profile', furId, me?.id];
  const url = '/users/' + encodeURIComponent(furId);
  const q = useQuery({
    queryKey, enabled: !loading,
    queryFn: ({ signal }) => api<ProfileData>(url + '?summary=1', { signal }),
  });
  const tab = q.data?.counts[selected] == null ? 'posts' : selected;
  const list = useInfiniteQuery({
    queryKey: [...queryKey, tab],
    enabled: !!q.data?.counts[tab] && !loading,
    initialPageParam: '',
    queryFn: ({ pageParam, signal }) => api<Page>(
      url + '?tab=' + tab + '&limit=20&cursor=' + encodeURIComponent(pageParam), { signal }),
    getNextPageParam: page => page.nextCursor,
  });
  const follow = async () => {
    if (!me) return openLogin(`/furid/${furId}`);
    if (!q.data) return;
    const account = q.data.user;
    await toggleFollow('user', account.id, !account.followed, (followed, count) => {
      cache.setQueryData<ProfileData>(queryKey, current => {
        if (!current) return current;
        const stats = current.user.stats;
        const followers = count ?? Math.max(0, (account.stats?.followers ?? 0) + Number(followed) - Number(!!account.followed));
        return { ...current, user: { ...current.user, followed, stats: stats && { ...stats, followers } } };
      });
      if (count !== undefined) {
        void cache.invalidateQueries({ queryKey });
        void cache.invalidateQueries({ queryKey: ['me-list'] });
      }
    });
  };
  if (loading || q.isLoading) return <ProfilePageSkeleton />;
  if (!q.data) return (
    <div className="page-wrap py-16 text-center text-sm text-muted-foreground">
      {q.error instanceof ApiError && q.error.status === 404 ? '用户不存在' : <ListRetry retry={() => void q.refetch()} />}
    </div>
  );
  const { user, isSelf, counts } = q.data;
  const stats = user.stats || { posts: 0, replies: 0, likes: 0, followers: 0, following: 0, favorites: 0 };
  /* 背景口径：cover 为「#RRGGBB」时渲染纯色，否则按图片封面渲染 */
  const coverIsColor = /^#[0-9a-fA-F]{6}$/.test(user.cover || '');
  const coverSrcSet = coverIsColor ? '' : thumbSrcSet(user.cover || undefined, MEDIA_WIDTHS);
  const tabs = (Object.keys(labels) as Tab[]).filter(key => counts[key] !== null);
  const hasItems = !!counts[tab];
  const pages = hasItems ? list.data?.pages || [] : [];
  const replies = tab === 'replies' ? pages.flatMap(page => page.items as Reply[]) : [];
  const cards = tab !== 'replies' ? pages.flatMap(page => page.items as Content[]) : [];
  return (
    <div className="page-wrap py-4 max-md:py-2.5">
      {/* 资料卡：封面 + 左对齐信息 + 右侧数据 */}
      <div className="card-surface overflow-hidden">
        <div className={cn('h-28 md:h-44', !user.cover && 'bg-accent')} style={coverIsColor ? { background: user.cover as string } : undefined}>
          {user.cover && !coverIsColor ? <img src={user.cover} srcSet={coverSrcSet} sizes={coverSrcSet ? '(max-width: 768px) 100vw, 720px' : undefined} alt="" loading="lazy" decoding="async" className="size-full object-cover" /> : null}
        </div>
        <div className="px-5 pb-5 max-md:px-3.5 max-md:pb-3.5">
          <div className="flex items-end justify-between">
            <div className="-mt-10 shrink-0 rounded-full border-4 border-card bg-card"><UserAvatar user={user} size={72} badges /></div>
            <div className="flex gap-2 max-md:gap-1.5 max-md:[&>button]:relative max-md:[&>button]:px-2.5 max-md:[&>button]:after:absolute max-md:[&>button]:after:inset-x-0 max-md:[&>button]:after:-inset-y-1.5">
              {isSelf ? (
                <Button variant="outline" size="sm" onClick={() => { if (window.matchMedia('(min-width: 768px)').matches) openSettings(); else router.push('/settings'); }}><Settings />编辑资料</Button>
              ) : (
                <>
                  <Button variant={user.followed ? 'secondary' : 'default'} size="sm" aria-pressed={!!user.followed} onClick={follow}>{user.followed ? <UserCheck /> : <UserPlus />}{user.followed ? '已关注' : '关注'}</Button>
                  <Button variant="outline" size="sm" onClick={() => { if (!me) return openLogin(`/furid/${furId}`); openMessageDialog({ userId: user.id }); }}><MessageCircle />私信</Button>
                </>
              )}
            </div>
          </div>
          <div className="mt-2 min-w-0">
            <h1 className="flex items-center gap-2 text-lg font-semibold leading-6">
              <span className="line-clamp-2 text-balance wrap-anywhere">{user.nickname}</span>
              {user.certified ? <span className="shrink-0 rounded-sm bg-admin-soft px-1.5 text-[10px] font-normal leading-5 text-admin">认证</span> : null}
            </h1>
            <p className="mt-1.5 flex flex-wrap wrap-anywhere items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
              <span className="chip stat-num">UID {user.fur_id}</span>
              <span>加入于 {formatDate(user.created_at)}</span>
              {user.reg_location ? <span>注册IP属地：{user.reg_location}</span> : null}
            </p>
            <p className={cn('mt-2 wrap-anywhere text-sm leading-6', user.bio ? 'text-foreground/80' : 'text-muted-foreground')}>{user.bio || '这个人很神秘，什么都没有写'}</p>
            {/* 数据看板：纯文字行（数字+标签），无底盒无分隔线，左缘与卡片内边距对齐 */}
            <div className="mt-3 flex flex-wrap items-baseline gap-x-6 gap-y-1 max-md:justify-between max-md:gap-x-2">
              {([['内容', stats.posts], ['粉丝', stats.followers], ['关注', stats.following], ['获赞', stats.likes]] as [string, number][]).map(([label, value]) => {
                const content = <>
                  <b className="stat-num text-base font-semibold leading-5">{formatCount(Number(value))}</b>
                  <span className="text-xs text-muted-foreground">{label}</span>
                </>;
                if (label === '粉丝' || label === '关注') return (
                  <ProfileRelations key={label} kind={label === '粉丝' ? 'followers' : 'following'} url={url} viewer={me?.id}>
                    {content}
                  </ProfileRelations>
                );
                return <span key={label} className="inline-flex items-baseline gap-1.5 max-md:gap-1">{content}</span>;
              })}
            </div>
          </div>
        </div>
      </div>

      {/* 内容页签 */}
      <div className="card-surface mt-3 px-5 max-md:px-1">
        <div className="tab-row border-b-0 max-md:gap-0" role="tablist" aria-label="主页内容">
          {tabs.map(key => (
            <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
              className={cn('tab-item inline-flex min-h-11 items-center justify-center gap-1 max-md:flex-1 max-md:flex-col max-md:gap-0 max-md:py-1.5', tab === key && 'tab-item-active')}>
              {labels[key]} <span className="stat-num text-xs font-normal">{formatCount(counts[key]!)}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3" key={tab}>
        {hasItems && list.isLoading ? <PostListSkeleton count={2} /> :
          hasItems && list.isError && !list.data ? <ListRetry retry={() => void list.refetch()} /> :
          !cards.length && !replies.length ? (
            <div className="card-surface"><EmptyState text={tab === 'posts' ? '暂无内容' : '暂无' + labels[tab]} /></div>
          ) : tab === 'replies' ? (
            <div className="space-y-3">{replies.map(item => (
              <Link key={item.id} href={contentHref({ type: item.content_type, id: item.content_id, slug: item.slug }) + '#comment-' + item.id}
                className="card-surface block wrap-anywhere p-4 hover:border-primary/30">
                <p className="text-sm leading-6">{item.content}</p>
                <p className="mt-1 text-xs text-muted-foreground">回复《{item.content_title}》 · {formatDate(item.created_at)}</p>
              </Link>
            ))}</div>
          ) : tab === 'posts' ? (
            <div className="grid items-start gap-3 xl:grid-cols-2">{cards.map(item => <PostCard key={item.id} content={item} />)}</div>
          ) : tab === 'articles' ? (
            <ArticleList items={cards} />
          ) : (
            // 分页独立排版，追加下一批时不重新分配前面的瀑布流列。
            pages.map((page, i) => <WorkGrid key={i} items={page.items as Content[]} showAuthor={tab !== 'works'} />)
          )}
        {hasItems && <ListMore query={list} />}
      </div>
    </div>
  );
}
