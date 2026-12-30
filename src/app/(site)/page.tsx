import { PublicList } from '@/components/public-list';
import { PageSchema } from '@/components/page-schema';
import { describe, pageMetadata, type Params } from '@/lib/seo';
import { HomeSwitch } from '@/components/site/home-switch';

export const generateMetadata = pageMetadata('home');

export default async function Page(props: Params) {
  const data = await describe('home', props);
  return <><PageSchema data={data.schema} />
    <PublicList route="home" params={props.searchParams}>
      <HomeSwitch />
    </PublicList>
  </>;
}
