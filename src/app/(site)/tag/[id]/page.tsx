'use client';
import { useParams } from 'next/navigation';
import { useSite } from '@/components/site-provider';
import { ContentListPage } from '@/components/content-list';

export default function Page() {
  const { id } = useParams<{ id: string }>();
  const site = useSite();
  const tag = site?.tags.find((t) => t.id === Number(id));
  return <ContentListPage type="all" title={`#${tag?.name || '词条'}`} description="该词条下的全部内容" fixedTag={tag?.slug || ''} blockPage="tag" />;
}
