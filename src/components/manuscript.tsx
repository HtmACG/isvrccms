import Link from 'next/link';
import { FileText, Image as ImageIcon, PenLine, Video } from 'lucide-react';
import { MEDIA_WIDTHS, thumbSrcSet } from '@/lib/thumb';
import type { Content } from '@/lib/types';
import { timeAgo } from '@/lib/utils';

export const manuscriptTypes = {
  post: { label: '帖子', Icon: FileText, path: '/publish/post' },
  work: { label: '图文', Icon: ImageIcon, path: '/work-publish' },
  video: { label: '视频', Icon: Video, path: '/publish/video' },
  article: { label: '文章', Icon: PenLine, path: '/article-publish' },
};

export function editHref(item: Pick<Content, 'type' | 'id'>) {
  return (manuscriptTypes[item.type] ?? manuscriptTypes.post).path + '?id=' + item.id;
}

export function ManuscriptCover({ item }: { item: Content }) {
  const thumb = item.cover || item.images?.[0];
  if (!thumb) return null;
  const srcSet = thumbSrcSet(thumb, MEDIA_WIDTHS);
  return (
    <img src={thumb} srcSet={srcSet} sizes={srcSet ? '80px' : undefined} alt="" loading="lazy"
      className="h-12 w-16 shrink-0 rounded-md bg-muted object-cover md:w-20" />
  );
}

export function DraftRow({ item }: { item: Content }) {
  const { label, Icon } = manuscriptTypes[item.type] ?? manuscriptTypes.post;
  return (
    <Link href={editHref(item)} className="draft-row group flex items-center gap-3 py-3 first:pt-0 last:pb-0">
      <ManuscriptCover item={item} />
      <div className="min-w-0 flex-1">
        <h2 className="line-clamp-2 wrap-anywhere text-sm font-medium leading-5 group-hover:text-primary-ink">{item.title?.trim() || '未命名草稿'}</h2>
        <div className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground">
          <Icon aria-hidden className="size-3.5" />{label}
          <span className="ml-2">{timeAgo(item.updated_at || item.created_at)}更新</span>
        </div>
      </div>
      <span className="shrink-0 text-xs font-medium text-primary-ink">继续编辑</span>
    </Link>
  );
}
