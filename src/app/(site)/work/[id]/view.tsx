'use client';
import type { Content } from '@/lib/types';
import { useParams } from 'next/navigation';
import { ContentDetail } from '@/components/content-detail';
import { WorkNotePage } from '@/components/work-modal';
import { useDesktopViewport } from '@/components/image-viewer';

/** 图文查看：桌面端为旧版小红书式左图右文版式，移动端保留纵向详情页 */
export default function Page({ initial }: { initial?: Content }) {
  const { id } = useParams<{ id: string }>();
  const desktop = useDesktopViewport();
  if (desktop && id) return <WorkNotePage id={Number(id)} />;
  return <ContentDetail initial={initial} type="work" />;
}