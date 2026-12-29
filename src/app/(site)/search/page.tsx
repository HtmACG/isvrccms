'use client';
import { replaceFilters, useListScroll } from '@/components/use-list-navigation';
import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Clock3, Eye, Hash, Heart, MessageCircle, Play, Search as SearchIcon, Trash2 } from 'lucide-react';
import { contentHref } from '@/components/post-card';
import { UserAvatar } from '@/components/user-avatar';
import { MediaImage } from '@/components/media-image';
import { api } from '@/lib/client';
import type { Content, Tag, User } from '@/lib/types';
import { cn, formatCount, timeAgo } from '@/lib/utils';
import { SearchResultsSkeleton } from '@/components/skeletons';

/* 搜索页（掘金式排布）：搜索框与结果 tabs 同卡；结果为单卡列表行（标题/摘要高亮 + 元信息 + 右缩略图），
   类型筛选带计数、支持排序；无关键词时展示搜索历史与热门标签。 */

const HISTORY_KEY = 'isvrc.search.history';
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

function EmptyResult({ img, text, q }: { img: string; text: string; q: string }) {
  return (
    <div className="card-surface mt-4 py-12 text-center">
      <img src={img} alt="" className="mx-auto h-24 w-auto" />
      <p className="mt-3 text-sm text-foreground/80">{text}</p>
      <p className="mt-1.5 text-xs text-muted-foreground">换个关键词试试，「<span className="text-primary">{q}</span>」也许有更短的说法</p>
    </div>
  );
}

/* 内容结果行：左文字（标题/摘要高亮 + 作者·时间·互动数）右缩略图，整行可点 */
function ContentRow({ item, q }: { item: Content; q: string }) {
  const thumb = item.cover || item.images?.[0] || '';
  return (
    <Link href={contentHref(item)} className="group flex gap-4 border-b border-border/60 px-4 py-4 transition-colors last:border-b-0 hover:bg-muted/40 max-md:gap-3 max-md:px-3.5 max-md:active:bg-muted/40">
      <div className="min-w-0 flex-1">
        <h2 className="line-clamp-2 text-base font-semibold leading-6 group-hover:text-primary-ink [overflow-wrap:anywhere]">
          {item.is_pinned ? <span className="mr-1.5 inline-block -translate-y-px rounded-[3px] bg-primary px-1.5 text-[10px] font-semibold leading-4 text-white">置顶</span> : null}
          <Highlight text={item.title} q={q} />
        </h2>
        {item.summary ? <p className="mt-1 line-clamp-2 text-sm leading-6 text-muted-foreground max-md:text-sm max-md:text-secondary-foreground/80"><Highlight text={item.summary} q={q} /></p> : null}
        <div className="stat-num mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground max-md:gap-x-3 max-md:text-secondary-foreground/80">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <UserAvatar user={item.author} size={18} />
            <span className="max-w-28 truncate">{item.author?.nickname || '匿名'}</span>
          </span>
          <span>{timeAgo(item.published_at || item.created_at)}</span>
          <span className="inline-flex items-center gap-1"><Eye className="size-3.5" />{formatCount(item.view_count)}</span>
          <span className="inline-flex items-center gap-1"><Heart className="size-3.5" />{formatCount(item.like_count)}</span>
          <span className="inline-flex items-center gap-1"><MessageCircle className="size-3.5" />{formatCount(item.comment_count)}</span>
          <span className="chip">{KIND_LABEL[item.type] || '内容'}</span>
        </div>
      </div>
      {thumb ? (
        <div className="relative h-20 w-30 shrink-0 overflow-hidden rounded-md bg-muted max-md:h-16 max-md:w-24">
          <MediaImage src={thumb} alt="" loading="lazy" sizes="120px" className="size-full object-cover" fallbackClassName="size-full" />
          {item.type === 'video' ? <span className="absolute inset-0 grid place-items-center"><span className="grid size-7 place-items-center rounded-full bg-black/45 text-white"><Play className="size-3.5 fill-current" /></span></span> : null}
        </div>
      ) : null}
    </Link>
  );
}

function SearchInner() {
  const router = useRouter();
  const params = useSearchParams();
  const q = (params.get('q') || '').trim();
  const [input, setInput] = React.useState(q);
  const selectedTab = params.get('tab');
  const tab = selectedTab === 'users' || selectedTab === 'tags' ? selectedTab : 'contents';
  const kind = Object.keys(KIND_LABEL).find(key => key === params.get('kind')) || 'all';
  const sort = SORTS.find(([key]) => key === params.get('sort'))?.[0] || 'default';
  const composing = React.useRef(false);
  const [history, setHistory] = React.useState<string[]>([]);
  React.useEffect(() => { setHistory(readHistory()); }, [q]);
  React.useEffect(() => { setInput(q); }, [q]);

  const search = useQuery({
    queryKey: ['search', q],
    queryFn: ({ signal }) => api<{ contents: Content[]; users: User[]; tags: Tag[] }>(`/search?q=${encodeURIComponent(q)}`, { signal }),
    enabled: Boolean(q),
  });
  useListScroll(!!search.data);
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
  const kindCount = (k: string) => (k === 'all' ? contents.length : contents.filter((x) => x.type === k).length);
  const filtered = contents.filter((x) => kind === 'all' || x.type === kind);
  const sorted = sort === 'default' ? filtered : [...filtered].sort((a, b) => sort === 'new'
    ? new Date(b.published_at || b.created_at).getTime() - new Date(a.published_at || a.created_at).getTime()
    : (b.like_count || 0) - (a.like_count || 0));
  const total = contents.length + users.length + tags.length;

  return (
    <div className="page-wrap search-view py-4">
      {/* 搜索框 + 结果 tabs 同卡（掘金口径） */}
      <div className="card-surface">
        <form onSubmit={submit} className="relative p-4 max-md:p-3">
          <SearchIcon className="pointer-events-none absolute left-7 top-1/2 size-4 -translate-y-1/2 text-muted-foreground max-md:left-6" />
          <input onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }} value={input} onChange={(e) => setInput(e.target.value)} placeholder="搜索内容、用户、词条" autoFocus={!q} className="h-11 w-full rounded-md border border-border bg-card pl-10 pr-24 text-sm outline-none transition-colors max-md:text-base focus:border-primary" />
          <button type="submit" className="absolute right-6 top-1/2 h-8 -translate-y-1/2 rounded-md bg-primary px-5 text-sm font-medium text-white transition-colors hover:bg-primary-deep max-md:right-3 max-md:h-11 max-md:px-4 max-md:text-sm">搜索</button>
        </form>
        {q ? (
          <div className="tab-row border-b-0 px-4 max-md:px-3">
            {([['contents', '内容', contents.length], ['users', '用户', users.length], ['tags', '词条', tags.length]] as const).map(([key, label, count]) => (
              <button key={key} onClick={() => replaceFilters({ tab: key === 'contents' ? null : key })} className={cn('tab-item inline-flex items-center gap-1 text-sm', tab === key && 'tab-item-active')}>
                {label}
                {search.data ? <span className="stat-num text-xs text-muted-foreground">{count}</span> : null}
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
      ) : search.isLoading ? <SearchResultsSkeleton /> : search.isError ? (
        <button className="card-surface mt-3 min-h-11 w-full" onClick={() => void search.refetch()}>加载失败，点击重试</button>
      ) : (
        <>
          <p className="mt-4 text-xs text-muted-foreground">共找到 <b className="stat-num font-semibold text-foreground">{total}</b> 条与「<span className="text-primary">{q}</span>」相关的结果</p>
          {tab === 'contents' ? (
            sorted.length ? (
              <div className="card-surface mt-2.5">
                {/* 类型筛选（带计数）+ 排序 */}
                <div className="flex flex-wrap items-center gap-1 px-3 py-2">
                  {['all', 'work', 'video', 'article'].map((k) => (
                    <button key={k} onClick={() => replaceFilters({ kind: k === 'all' ? null : k })} className={cn('stat-num rounded-md px-2.5 py-1.5 text-sm max-md:min-h-11 max-md:px-2', kind === k ? 'bg-accent font-medium text-accent-foreground' : 'text-secondary-foreground/80 hover:text-foreground')}>
                      {KIND_LABEL[k]}{search.data ? <span className="ml-1 text-xs opacity-70">{kindCount(k)}</span> : null}
                    </button>
                  ))}
                  <div className="ml-auto flex items-center gap-1 max-md:ml-0 max-md:w-full max-md:border-t max-md:border-border/60 max-md:pt-1.5">
                    {SORTS.map(([key, label]) => (
                      <button key={key} onClick={() => replaceFilters({ sort: key === 'default' ? null : key })} className={cn('rounded-md px-2 py-1 text-xs max-md:min-h-11 max-md:px-2', sort === key ? 'font-medium text-primary' : 'text-secondary-foreground/75 hover:text-foreground')}>{label}</button>
                    ))}
                  </div>
                </div>
                {sorted.map((item) => <ContentRow key={item.id} item={item} q={q} />)}
              </div>
            ) : <EmptyResult img="/brand/lost.png" text="没有找到相关内容" q={q} />
          ) : null}
          {tab === 'users' ? (
            users.length ? (
              <div className="card-surface mt-2.5">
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
            ) : <EmptyResult img="/brand/small/stickers/yiwen.webp" text="没有找到相关用户" q={q} />
          ) : null}
          {tab === 'tags' ? (
            tags.length ? (
              <div className="mt-2.5 grid grid-cols-2 gap-3 sm:grid-cols-3">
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
            ) : <EmptyResult img="/brand/small/stickers/yiwen.webp" text="没有找到相关词条" q={q} />
          ) : null}
        </>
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