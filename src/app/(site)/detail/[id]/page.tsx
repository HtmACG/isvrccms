import { PageSchema } from '@/components/page-schema';
import { describe, pageMetadata, type Params } from '@/lib/seo';
import { ContentDetail } from '@/components/content-detail';

export const generateMetadata = pageMetadata('post');

export default async function Page(props: Params) {
  const data = await describe('post', props);
  return <><PageSchema data={data.schema} /><ContentDetail type="post" initial={data.content} /></>;
}
