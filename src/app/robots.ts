import type { MetadataRoute } from 'next';
import { origin, siteData } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export default async function robots(): Promise<MetadataRoute.Robots> {
  const [base,{site}] = await Promise.all([origin(),siteData()]);
  if (!base || !site.status) return {rules:{userAgent:'*',disallow:'/'}};
  return {
    rules:{userAgent:'*',allow:'/',disallow:['/api/','/admin/','/settings','/chat','/mine','/notifications','/*?*preview=']},
    sitemap:base + '/sitemap.xml',
  };
}
