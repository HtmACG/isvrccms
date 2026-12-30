'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { UserAvatar } from '@/components/user-avatar';
import { ListMore, ListRetry } from '@/components/empty-state';
import { api } from '@/lib/client';
import type { User } from '@/lib/types';

type Relation = 'followers' | 'following';
type People = { items: Pick<User,'fur_id'|'avatar'|'nickname'|'bio'>[]; nextCursor: number | null; hidden?: boolean };

export function ProfileRelations({ kind, url, viewer, children }: React.PropsWithChildren<{
  kind: Relation; url: string; viewer?: number;
}>) {
  const [open, setOpen] = React.useState(false);
  const tab = useSearchParams().get('tab');
  const title = kind === 'followers' ? '粉丝' : '关注';
  React.useEffect(() => {
    // 用户菜单原有的直达链接只在进入主页时打开一次。
    setOpen(tab === kind);
  }, [kind, url, tab]);
  const change = (next: boolean) => {
    setOpen(next);
    if (!next && tab === kind) {
      const href = new URL(location.href);
      href.searchParams.delete('tab');
      window.history.replaceState(null, '', href);
    }
  };
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger className="group -my-2 inline-flex min-h-11 min-w-11 items-center gap-1.5 rounded-md hover:text-primary max-md:gap-1 [&:hover_span]:text-primary">
        {children}
      </DialogTrigger>
      <DialogContent aria-describedby={undefined} className="flex max-w-sm flex-col gap-2 overflow-hidden px-4 [&>button]:right-1.5 [&>button]:top-2.5 [&>button]:p-3">
        <DialogTitle className="px-1">{title}</DialogTitle>
        <PeopleList kind={kind} title={title} url={url} viewer={viewer} close={() => change(false)} />
      </DialogContent>
    </Dialog>
  );
}

function PeopleList({kind, title, url, viewer, close}: {
  kind: Relation; title: string; url: string; viewer?: number; close: () => void;
}) {
  const list = useInfiniteQuery({
    queryKey: ['relations', url, viewer, kind], gcTime: 0, staleTime: 0,
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => api<People>(url + '?relation=' + kind + '&cursor=' + pageParam, { signal }),
    getNextPageParam: page => page.nextCursor,
  });
  const people = list.data?.pages.flatMap(p => p.items);
  if (list.isError && !people) return <ListRetry retry={() => void list.refetch()} />;
  if (!people?.length) return (
    <p className="py-8 text-center text-sm text-muted-foreground" role="status">
      {list.isPending ? '加载中…' : list.data?.pages[0].hidden ? '该列表已隐藏' : '暂无' + title}
    </p>
  );
  return (
    <div className="min-h-0 overflow-y-auto overscroll-contain">
      {people.map(person => (
        <Link key={person.fur_id} href={`/furid/${person.fur_id}`} onClick={close}
          className="flex items-center gap-3 rounded-md px-1 py-2.5 hover:bg-muted focus-visible:bg-muted">
          <UserAvatar user={person} size={40} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{person.nickname}</p>
            {person.bio && <p className="mt-1 truncate text-xs text-muted-foreground">{person.bio}</p>}
          </div>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
        </Link>
      ))}
      <ListMore query={list} />
    </div>
  );
}
