import { PageSchema } from '@/components/page-schema';
import { describe, pageMetadata, type Params } from '@/lib/seo';
import View from './view';

export const generateMetadata = pageMetadata('links');

export default async function Page(props: Params) {
  const data = await describe('links', props);
  return <><PageSchema data={data.schema} /><View /></>;
}
