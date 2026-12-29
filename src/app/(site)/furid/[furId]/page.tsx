'use client';
import * as React from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, Settings, UserPlus, UserCheck } from 'lucide-react';
import { useFollow } from '@/components/use-reactions';
import { useAuth } from '@/components/auth-provider';
import { UserAvatar } from '@/components/user-avatar';
import { PostCard } from '@/components/post-card';
import { WorkGrid } from '@/components/work-grid';
import { ArticleList } from '@/components/article-list';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/client';
import type { Content, User } from '@/lib/types';
import { cn, formatCount, formatDate } from '@/lib/utils';
import { EmptyState } from '@/components/empty-state';
import { useSettingsDialog } from '@/components/site/settings-dialog';
import { useLoginDialog } from '@/components/site/login-dialog';
import { useMessageDialog } from '@/components/site/message-dialog';
import { ProfilePageSkeleton } from '@/components/skeletons';
import { MEDIA_WIDTHS, thumbSrcSet } from '@/lib/thumb';

interface ProfileData { user: User; isSelf: boolean; contents: Content[]; works: Content[]; articles: Content[]; replies: any[]; liked: Content[] | null; favorites: Content[] | null }

export default function ProfilePage() {
  const { furId } = useParams<{ furId: string }>();
  const { user: me } = useAuth();
  const router = useRouter();
  const { openSettings } = useSettingsDialog();
  const { openLogin } = useLoginDialog();
  const { open: openMessageDialog } = useMessageDialog();
  const [tab, setTab] = React.useState<'posts' | 'works' | 'articles' | 'replies' | 'liked' | 'favorites'>('posts');
  const cache = useQueryClient();
  const toggleFollow = useFollow();
  const queryKey = ['profile', furId, me?.id];
  const q = useQuery({ queryKey, queryFn: () => api<ProfileData>(`/users/${furId}`) });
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
      if (count !== undefined) void q.refetch();
    });
  };
  if (q.isLoading) return <ProfilePageSkeleton />;
  if (!q.data) return <div className="page-wrap py-20 text-center text-sm text-muted-foreground">用户不存在</div>;
  const { user, isSelf, contents, works, articles, replies, liked, favorites } = q.data;
  const stats = user.stats || { posts: 0, replies: 0, likes: 0, followers: 0, following: 0, favorites: 0 };
  /* 背景口径：cover 为「#RRGGBB」时渲染纯色，否则按图片封面渲染 */
  const coverIsColor = /^#[0-9a-fA-F]{6}$/.test(user.cover || '');
  const coverSrcSet = coverIsColor ? '' : thumbSrcSet(user.cover || undefined, MEDIA_WIDTHS);
  const posts = contents.filter((c) => c.type === 'post' || c.type === 'video');
  const likedItems = liked || [];
  const favoriteItems = favorites || [];
  // 隐私开关由服务端决定是否返回列表（隐藏时为 null），前端不再依赖用户对象上的 hide_* 字段
  const tabs = [['posts', `发布 ${posts.length}`], ['works', `图文 ${works.length}`], ['articles', `文章 ${articles.length}`], ['replies', `回复 ${replies.length}`], ...(liked !== null ? [['liked', `喜欢 ${likedItems.length}`]] : []), ...(favorites !== null ? [['favorites', `收藏 ${favoriteItems.length}`]] : [])];
  return (
    <div className="page-wrap py-4">
      {/* 资料卡：封面 + 左对齐信息 + 右侧数据 */}
      <div className="animate-rise overflow-hidden rounded-lg border border-border bg-card">
        <div className={cn('h-36 md:h-44', !user.cover && 'bg-accent')} style={coverIsColor ? { background: user.cover as string } : undefined}>
          {user.cover && !coverIsColor ? <img src={user.cover} srcSet={coverSrcSet} sizes={coverSrcSet ? '(max-width: 768px) 100vw, 720px' : undefined} alt="" loading="lazy" decoding="async" className="size-full object-cover" /> : null}
        </div>
        <div className="px-5 pb-5">
          <div className="flex items-end justify-between">
            <div className="-mt-10 rounded-full border-4 border-card bg-card"><UserAvatar user={user} size={84} badges /></div>
            <div className="flex gap-2 pb-1">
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
          <div className="mt-3 min-w-0">
            <h1 className="flex items-center gap-2 text-xl font-bold leading-7">
              <span className="truncate">{user.nickname}</span>
              {user.certified ? <span className="shrink-0 rounded-sm bg-admin-soft px-1.5 text-[10px] font-normal leading-5 text-admin">认证</span> : null}
            </h1>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-muted-foreground">
              <span className="chip stat-num">UID {user.fur_id}</span>
              <span>加入于 {formatDate(user.created_at)}</span>
              {user.reg_location ? <span>注册IP属地：{user.reg_location}</span> : null}
            </p>
            <p className={cn('mt-2 text-[13px] leading-6', user.bio ? 'text-foreground/80' : 'text-muted-foreground')}>{user.bio || '这个人很神秘，什么都没有写'}</p>
            {/* 数据看板：纯文字行（数字+标签），无底盒无分隔线，左缘与卡片内边距对齐 */}
            <div className="mt-3 flex flex-wrap items-baseline gap-x-6 gap-y-1">
              {([['发布', stats.posts], ['粉丝', stats.followers], ['关注', stats.following], ['获赞', stats.likes]] as [string, number][]).map(([label, value]) => (
                <span key={label} className="inline-flex items-baseline gap-1.5">
                  <b className="stat-num text-[15px] font-bold leading-5">{formatCount(Number(value))}</b>
                  <span className="text-[11px] text-muted-foreground">{label}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 内容页签 */}
      <div className="card-surface mt-3 px-5">
        <div className="tab-row border-b-0 text-xs" role="tablist">
          {tabs.map(([key, label]) => <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key as any)} className={cn('tab-item text-[13px]', tab === key && 'tab-item-active')}>{label}</button>)}
        </div>
      </div>

      <div className="mt-3">
        {tab === 'replies' ? (
          replies.length ? <div className="space-y-3">{replies.map((item) => <Link key={item.id} href={`/detail/${item.content_id}`} className="card-surface block p-4 hover:border-primary/30"><p className="text-xs leading-6">{item.content}</p><p className="mt-2 text-[10px] text-muted-foreground">回复《{item.content_title}》 · {formatDate(item.created_at)}</p></Link>)}</div> : <div className="card-surface"><EmptyState text="暂无回复" /></div>
        ) : tab === 'posts' ? (
          posts.length ? <div className="grid items-start gap-3 xl:grid-cols-2">{posts.map((item) => <PostCard key={item.id} content={item} />)}</div> : <div className="card-surface"><EmptyState text="暂无内容" /></div>
        ) : tab === 'works' ? (
          <WorkGrid items={works} showAuthor={false} emptyText="暂无图文" />
        ) : tab === 'articles' ? (
          <ArticleList items={articles} emptyText="暂无文章" />
        ) : tab === 'liked' ? (
          <WorkGrid items={likedItems} emptyText="暂无喜欢" />
        ) : (
          <WorkGrid items={favoriteItems} emptyText="暂无收藏" />
        )}
      </div>
    </div>
  );
}