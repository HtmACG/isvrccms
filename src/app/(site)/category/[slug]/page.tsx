'use client';
import { useParams } from 'next/navigation';
import { useSite } from '@/components/site-provider';
import { ContentListPage } from '@/components/content-list';

export default function Page() {
  const { slug } = useParams<{ slug: string }>();
  const site = useSite();
  const category = site?.categories.find((c) => c.slug === slug);
  return <ContentListPage type="post" title={category?.name || '分类'} description={category?.description || ''} fixedCategory={slug} blockPage="category" />;
}
