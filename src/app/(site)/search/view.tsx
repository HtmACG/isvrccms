'use client';
import { CommentCount } from '@/components/comment-count';
import { replaceFilters, useListScroll, useListNavigation } from '@/components/use-list-navigation';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Clock3, Eye, Hash, Heart, MessageCircle, Play, Search as SearchIcon, Trash2 } from 'lucide-react';
import { contentHref } from '@/components/post-card';
import { UserAvatar } from '@/components/user-avatar';
import { MediaImage } from '@/components/media-image';
import { api } from '@/lib/client';
import type { Content, Tag, User } from '@/lib/types';
import { cn, formatCount, timeAgo } from '@/lib/utils';
import { SearchResultsSkeleton } from '@/components/skeletons';
import { ListPagination } from '@/components/list-pagination';
import { EmptyState, ListRetry } from '@/components/empty-state';
import { useAuth } from '@/components/auth-provider';
import { useSite } from '@/components/site-provider';

interface SearchResult {
  contents: Content[];
  users: User[];
  tags: Tag[];
  pagination: { page: number; totalPages: number };
}

const HISTORY_KEY = 'isvrc.search.history';
const KINDS = ['all', 'work', 'video', 'article'];
const KIND_LABEL: Record<string, string> = { all: '全部', work: '图文', video: '视频', article: '文章', post: '动态' };
const SORTS = [['default', '综合排序'], ['new', '最新发布'], ['hot', '最多点赞']] as const;

function readHistory(): string[] {
  try { const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); return Array.isArray(raw) ? raw.filter((x) => typeof x === 'string').slice(0, 8) : []; } catch { return []; }
}
function pushHistory(term: string) {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify([term, ...readHistory().filter((x) => x !== term)].slice(0, 8))); } catch {}
}

/* 关键词高亮：大小写不敏感，命中片段用主色（不加底色，保持列表干净） */
function Highlight({ text, q }: { text?: string | null; q: string }) {
  if (!text) return null;
  if (!q) return <>{text}</>;
  const esc = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${esc})`, 'ig'));
  return <>{parts.map((p, i) => (p.toLowerCase() === q.toLowerCase() ? <span key={i} className="text-primary">{p}</span> : <React.Fragment key={i}>{p}</React.Fragment>))}</>;
}

function ContentRow({ item, q }: { item: Content; q: string }) {
  const site = useSite();
  const thumb = item.cover || item.images?.[0];
  const title = item.title || item.summary || KIND_LABEL[item.type];
  return (
    <Link href={contentHref(item)} className="group grid grid-cols-[minmax(0,1fr)_auto] gap-y-2 border-b border-border/60 p-4 last:border-b-0 hover:bg-muted/40 max-md:p-3.5">
      <div>
        <h2 className="line-clamp-2 text-base font-semibold leading-6 group-hover:text-primary-ink [overflow-wrap:anywhere]">
          {item.is_pinned ? <span className="mr-1.5 text-xs font-medium text-primary">置顶</span> : null}
          <Highlight text={title} q={q} />
        </h2>
        {item.summary && item.summary !== title ? (
          <p className="mt-1 line-clamp-2 text-sm leading-5 text-secondary-foreground/80 [overflow-wrap:anywhere]"><Highlight text={item.summary} q={q} /></p>
        ) : null}
      </div>
      {thumb ? (
        <div className="relative col-start-2 row-start-1 ml-3 h-16 w-24 overflow-hidden rounded-md bg-muted md:row-span-2 md:ml-5 md:h-20 md:w-32 max-[360px]:h-14 max-[360px]:w-20">
          <MediaImage src={thumb} alt="" loading="lazy" sizes="(max-width: 767px) 96px, 128px" className="size-full object-cover" fallbackClassName="size-full" />
          {item.type === 'video' ? <span className="absolute inset-0 grid place-items-center"><span className="grid size-7 place-items-center rounded-full bg-black/45 text-white"><Play className="size-3.5 fill-current" /></span></span> : null}
        </div>
      ) : null}
      <div className="stat-num row-start-2 flex min-w-0 items-center gap-3 self-end whitespace-nowrap text-xs text-muted-foreground max-md:col-span-2 max-md:gap-2">
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <UserAvatar user={item.author} size={18} />
          <span className="max-w-32 truncate">{item.author?.nickname || '匿名'}</span>
        </span>
        <span>{timeAgo(item.published_at || item.created_at)}</span>
        <span>{KIND_LABEL[item.type]}</span>
        <span className="hidden items-center gap-1 md:inline-flex"><Eye className="size-3.5" />{formatCount(item.view_count)}</span>
        <span className="inline-flex items-center gap-1 max-md:ml-auto"><Heart className="size-3.5" />{formatCount(item.like_count)}</span>
        {site?.features.comment !== false && <span className="inline-flex items-center gap-1"><MessageCircle className="size-3.5" /><CommentCount item={item} /></span>}
      </div>
    </Link>
  );
}

function SearchInner() {
  const router = useRouter();
  const { params, page } = useListNavigation();
  const { user, loading } = useAuth();
  const q = (params.get('q') || '').trim();
  const [input, setInput] = React.useState(q);
  const selectedTab = params.get('tab');
  const tab = selectedTab === 'users' || selectedTab === 'tags' ? selectedTab : 'contents';
  const kind = KINDS.find(key => key === params.get('kind')) || 'all';
  const sort = SORTS.find(([key]) => key === params.get('sort'))?.[0] || 'default';
  const composing = React.useRef(false);
  const [history, setHistory] = React.useState<string[]>([]);
  React.useEffect(() => { setHistory(readHistory()); }, [q]);
  React.useEffect(() => { setInput(q); }, [q]);

  const filters = new URLSearchParams({ q, tab, page: String(page) });
  if (tab === 'contents') {
    filters.set('kind', kind);
    filters.set('sort', sort);
  }
  const search = useQuery({
    queryKey: ['search', user?.id, filters.toString()],
    queryFn: ({ signal }) => api<SearchResult>(`/search?${filters}`, { signal }),
    enabled: Boolean(q) && !loading,
  });
  useListScroll(!!search.data);
  const pagination = search.data?.pagination;
  function changePage(next: number) {
    if (next === pagination?.page) return;
    replaceFilters({ page: next });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  const hotTags = useQuery({ queryKey: ['search-hot-tags'], queryFn: () => api<Tag[]>('/tags'), enabled: !q, staleTime: 120_000 });

  const go = (term: string) => {
    const t = term.trim();
    if (!t || t === q) return;
    pushHistory(t);
    router.push(`/search?q=${encodeURIComponent(t)}`);
  };
  const submit = (e: React.FormEvent) => { e.preventDefault(); if (!composing.current) go(input); };

  const contents = search.data?.contents || [];
  const users = search.data?.users || [];
  const tags = search.data?.tags || [];
  return (
    <div className="page-wrap search-view py-4">
      <div className="card-surface">
        <form onSubmit={submit} className="relative p-4 max-md:p-3">
          <SearchIcon className="pointer-events-none absolute left-7 top-1/2 size-4 -translate-y-1/2 text-muted-foreground max-md:left-6" />
          <input onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }} value={input} onChange={(e) => setInput(e.target.value)} placeholder="搜索内容、用户、词条" autoFocus={!q} className="h-11 w-full rounded-md border border-border bg-card pl-10 pr-24 text-sm outline-none transition-colors max-md:text-base focus:border-primary" />
          <button type="submit" className="absolute right-6 top-1/2 h-8 -translate-y-1/2 rounded-md bg-primary px-5 text-sm font-medium text-white transition-colors hover:bg-primary-deep max-md:right-3 max-md:h-11 max-md:px-4 max-md:text-sm">搜索</button>
        </form>
        {q ? (
          <div className="tab-row border-b-0 px-4 max-md:px-3">
            {([['contents', '内容'], ['users', '用户'], ['tags', '词条']] as const).map(([key, label]) => (
              <button key={key} aria-pressed={tab === key} onClick={() => tab !== key && replaceFilters({ tab: key === 'contents' ? null : key, page: null })} className={cn('tab-item inline-flex items-center gap-1 text-sm', tab === key && 'tab-item-active')}>
                {label}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {!q ? (
        /* 初始态：搜索历史 + 热门标签 */
        <div className="card-surface mt-4 p-6 max-md:p-4">
          <div className="text-center">
            <img src="/brand/small/mascot-head.webp" alt="" className="mx-auto h-16 w-auto" />
            <p className="mt-3 text-sm font-medium max-md:text-base">输入关键词，搜索全站内容、用户与词条</p>
          </div>
          {history.length ? (
            <div className="mt-6">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1"><Clock3 className="size-3.5" />搜索历史</span>
                <button onClick={() => { try { localStorage.setItem(HISTORY_KEY, '[]'); } catch {} setHistory([]); }} className="inline-flex items-center gap-1 transition-colors hover:text-primary"><Trash2 className="size-3" />清空</button>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {history.map((h) => <button key={h} onClick={() => go(h)} className="min-h-9 rounded-md border border-border bg-card px-3.5 py-2 text-sm text-secondary-foreground transition-colors hover:border-primary/40 hover:text-primary">{h}</button>)}
              </div>
            </div>
          ) : null}
          {hotTags.data?.length ? (
            <div className="mt-6">
              <p className="inline-flex items-center gap-1 text-sm text-secondary-foreground/80"><Hash className="size-3.5" />热门标签</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {hotTags.data.slice(0, 12).map((t) => <button key={t.id} onClick={() => go(t.name)} className="min-h-9 rounded-md bg-muted px-3.5 py-2 text-sm text-secondary-foreground transition-colors hover:bg-accent hover:text-primary">#{t.name}</button>)}
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="mt-3">
          {tab === 'contents' && (
            <div className="search-tools card-surface flex flex-wrap items-center justify-between gap-x-2 px-3 py-1 max-md:px-2">
              <div className="flex items-center gap-1">
                {KINDS.map(k => (
                  <button key={k} aria-pressed={kind === k} onClick={() => kind !== k && replaceFilters({ kind: k === 'all' ? null : k, page: null })}
                    className={cn('min-h-11 px-0.5 text-sm', kind === k ? 'font-medium text-accent-foreground' : 'text-secondary-foreground hover:text-primary')}>
                    <span className={cn('inline-block rounded-md px-2.5 py-1.5', kind === k && 'bg-accent')}>{KIND_LABEL[k]}</span>
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-4 px-3 max-sm:w-full max-sm:border-t max-sm:border-border/60">
                {SORTS.map(([key, label]) => (
                  <button key={key} aria-pressed={sort === key} onClick={() => sort !== key && replaceFilters({ sort: key === 'default' ? null : key, page: null })}
                    className={cn('min-h-11 text-[13px]', sort === key ? 'font-medium text-primary-ink' : 'text-secondary-foreground/80 hover:text-primary')}>{label}</button>
                ))}
              </div>
            </div>
          )}
          <div className={tab === 'contents' ? 'mt-2.5' : undefined} aria-busy={search.isFetching}>
            {search.isPending ? <SearchResultsSkeleton /> : search.isError ? (
              <ListRetry retry={() => void search.refetch()} />
            ) : tab === 'contents' ? (
              <div className="card-surface overflow-hidden">
                {contents.length ? contents.map(item => <ContentRow key={item.id} item={item} q={q} />)
                  : <EmptyState img="/brand/lost.png" text="没有找到相关内容" />}
              </div>
            ) : tab === 'users' ? (
              users.length ? (
                <div className="card-surface">
                  {users.map((u) => (
                    <Link key={u.id} href={`/furid/${u.fur_id}`} className="group flex items-center gap-3 border-b border-border/60 px-4 py-3.5 transition-colors last:border-b-0 hover:bg-muted/40 max-md:px-3">
                      <UserAvatar user={u} size={40} />
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2 text-sm font-medium group-hover:text-primary">
                          <span className="truncate"><Highlight text={u.nickname} q={q} /></span>
                          <span className="stat-num shrink-0 rounded-sm bg-muted px-1.5 py-0.5 text-xs font-normal text-muted-foreground">UID {u.fur_id}</span>
                        </p>
                        <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground"><Highlight text={u.bio || '这个人很神秘'} q={q} /></p>
                      </div>
                      <ArrowRight className="size-4 shrink-0 text-muted-foreground/50 transition-colors group-hover:text-primary" />
                    </Link>
                  ))}
                </div>
              ) : <EmptyState className="card-surface" img="/brand/small/stickers/yiwen.webp" text="没有找到相关用户" />
            ) : (
              tags.length ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {tags.map((t) => (
                    <Link key={t.id} href={`/tag/${t.id}`} className="card-surface group flex items-center gap-2.5 p-4 transition-colors hover:border-primary/40">
                      <span className="grid size-9 shrink-0 place-items-center rounded-md bg-accent text-accent-foreground"><Hash className="size-4" /></span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium group-hover:text-primary"><Highlight text={t.name} q={q} /></p>
                        <p className="stat-num mt-0.5 text-xs text-muted-foreground">{t.post_count} 篇内容</p>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : <EmptyState className="card-surface" img="/brand/small/stickers/yiwen.webp" text="没有找到相关词条" />
            )}
            {pagination && !search.isError && <ListPagination page={pagination.page} total={pagination.totalPages} onChange={changePage} />}
          </div>
        </div>
      )}
    </div>
  );
}

export default function SearchPage() {
  return (
    <React.Suspense fallback={<div className="page-wrap search-view py-4"><SearchResultsSkeleton /></div>}>
      <SearchInner />
    </React.Suspense>
  );
}