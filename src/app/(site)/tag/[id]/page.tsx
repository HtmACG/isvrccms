import { PublicList } from '@/components/public-list';
import { PageSchema } from '@/components/page-schema';
import { describe, pageMetadata, type Params } from '@/lib/seo';
import { notFound } from 'next/navigation';
import { ContentListPage } from '@/components/content-list';

export const generateMetadata = pageMetadata('tag');

export default async function Page(props: Params) {
  const data = await describe('tag', props);
  if (!data.taxon) notFound();
  return <><PageSchema data={data.schema} />
    <PublicList route="tag" params={props.searchParams} slug={data.taxon.slug}>
      <ContentListPage type="all" title={'#' + data.taxon.name} description="该词条下的全部内容" fixedTag={data.taxon.slug} blockPage="tag" />
    </PublicList>
  </>;
}
