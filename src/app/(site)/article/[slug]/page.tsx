import type { Metadata } from 'next';
import { ContentDetail } from '@/components/content-detail';
import { one } from '@/lib/db';
import { getSettings } from '@/lib/settings';
import { plain } from '@/lib/sanitize';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const column = /^\d+$/.test(slug) ? 'id' : 'slug';
  const article = await one<{ title: string; summary: string; slug: string; extra: Record<string, string> | null; cover: string }>(
    `SELECT title,summary,slug,extra,cover FROM contents WHERE ${column}=? AND type='article' AND status='published'
     AND deleted_at IS NULL AND (visibility IS NULL OR visibility='' OR visibility='public')`, [slug]);
  if (!article) return { robots: { index: false, follow: false } };
  const settings = await getSettings();
  const base = settings.site_url || process.env.SITE_URL;
  const canonical = new URL('/article/' + encodeURIComponent(article.slug || slug), base).href;
  const title = plain(article.extra?.seo_title || article.title);
  const description = plain(article.extra?.seo_description || article.summary || '').slice(0, 240);
  const images = article.cover && /^(\/[^/]|https?:\/\/)/.test(article.cover) ? [new URL(article.cover, base).href] : [];
  return {
    title: { absolute: title + ' - ' + (settings.site_browser_title || settings.site_name || 'IsvrcCMS') },
    description, alternates: { canonical },
    openGraph: { type: 'article', title, description, url: canonical, images },
  };
}

export default function Page() {
  return <ContentDetail type="article" />;
}
