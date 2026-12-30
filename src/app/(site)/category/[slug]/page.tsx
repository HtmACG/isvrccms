import { PublicList } from '@/components/public-list';
import { PageSchema } from '@/components/page-schema';
import { describe, pageMetadata, type Params } from '@/lib/seo';
import { notFound } from 'next/navigation';
import { ContentListPage } from '@/components/content-list';

export const generateMetadata = pageMetadata('category');

export default async function Page(props: Params) {
  const data = await describe('category', props);
  if (!data.taxon) notFound();
  return <><PageSchema data={data.schema} />
    <PublicList route="category" params={props.searchParams} slug={data.taxon.slug}>
      <ContentListPage type="post" title={data.taxon.name} description={data.taxon.description || ''} fixedCategory={data.taxon.slug} blockPage="category" />
    </PublicList>
  </>;
}
