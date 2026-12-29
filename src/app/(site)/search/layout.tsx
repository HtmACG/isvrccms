import type { Metadata } from 'next';
import { parsePageConfig } from '@/lib/pages';
import { getSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  const path = parsePageConfig(settings.page_config).search.path;
  return {
    title: '搜索', description: settings.site_description || '搜索公开内容',
    alternates: { canonical: new URL(path, settings.site_url || process.env.SITE_URL).href },
    robots: { index: false, follow: true },
  };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
