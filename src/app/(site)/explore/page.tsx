import { PublicList } from '@/components/public-list';
import { PageSchema } from '@/components/page-schema';
import { describe, pageMetadata, type Params } from '@/lib/seo';
import { ExplorePage } from '@/components/site/explore-page';

export const generateMetadata = pageMetadata('explore');

export default async function Page(props: Params) {
  const data = await describe('explore', props);
  return <><PageSchema data={data.schema} />
    <PublicList route="explore" params={props.searchParams}>
      <ExplorePage />
    </PublicList>
  </>;
}
