import { PublicList } from '@/components/public-list';
import { PageSchema } from '@/components/page-schema';
import { describe, pageMetadata, type Params } from '@/lib/seo';
import { ContentListPage } from '@/components/content-list';

export const generateMetadata = pageMetadata('videos');

export default async function Page(props: Params) {
  const data = await describe('videos', props);
  return <><PageSchema data={data.schema} />
    <PublicList route="videos" params={props.searchParams}>
      <ContentListPage type="video" mode="video" title="视频" description="社区视频内容合集" blockPage="videos" />
    </PublicList>
  </>;
}
