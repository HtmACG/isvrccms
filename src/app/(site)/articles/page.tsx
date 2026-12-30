import { PublicList } from '@/components/public-list';
import { PageSchema } from '@/components/page-schema';
import { describe, pageMetadata, type Params } from '@/lib/seo';
import { ArticlesPage } from '@/components/site/articles-page';

export const generateMetadata = pageMetadata('articles');

export default async function Page(props: Params) {
  const data = await describe('articles', props);
  return <><PageSchema data={data.schema} />
    <PublicList route="articles" params={props.searchParams}>
      <ArticlesPage />
    </PublicList>
  </>;
}
