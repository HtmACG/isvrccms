import { PageSchema } from '@/components/page-schema';
import { describe, pageMetadata, type Params } from '@/lib/seo';
import View from './view';

export const generateMetadata = pageMetadata('furid');

export default async function Page(props: Params) {
  const data = await describe('furid', props);
  return <><PageSchema data={data.schema} /><View /></>;
}
