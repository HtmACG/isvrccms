import { PageSchema } from '@/components/page-schema';
import { describe, pageMetadata, type Params } from '@/lib/seo';
import { ContentDetail } from '@/components/content-detail';

export const generateMetadata = pageMetadata('article');

export default async function Page(props: Params) {
  const data = await describe('article', props);
  return <><PageSchema data={data.schema} /><ContentDetail type="article" initial={data.content} /></>;
}
