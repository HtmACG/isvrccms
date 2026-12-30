import type { MetadataRoute } from 'next';
import { contentHref } from '@/lib/content-path';
import { visibilityWhere } from '@/lib/content';
import { query } from '@/lib/db';
import { detailKey, origin, siteData } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [base,{site,pages,categories}] = await Promise.all([origin(),siteData()]);
  if (!base || !site.status) return [];
  const urls = new Set(['/', '/faq', '/links']);
  for (const key of ['explore','articles','videos']) {
    const page = pages.items[key];
    if (page?.enabled && pages.home !== key) urls.add(page.path);
  }
  for (const c of categories) if (c.slug) urls.add('/category/'+encodeURIComponent(c.slug));
  const visible = "c.status='published' AND c.deleted_at IS NULL AND " + visibilityWhere(null).sql;
  const [tags, rows] = await Promise.all([
    query<{id:number}>(`SELECT DISTINCT t.id FROM tags t JOIN content_tags ct ON t.id=ct.tag_id
      JOIN contents c ON c.id=ct.content_id WHERE ${visible} AND t.slug<>'' ORDER BY t.id LIMIT 5000`),
    query<{id:number;type:string;slug:string;updated_at:string}>(
      `SELECT id,type,slug,updated_at FROM contents c WHERE ${visible} ORDER BY updated_at DESC,id DESC LIMIT 50000`),
  ]);
  for (const t of tags) urls.add('/tag/'+t.id);
  const entries:MetadataRoute.Sitemap = Array.from(urls,path=>({url:base+path}));
  for (const row of rows) {
    const path=contentHref(row);
    if (pages.items[detailKey(row.type)]?.enabled === false || urls.has(path)) continue;
    urls.add(path);
    entries.push({url:base+path,lastModified:new Date(row.updated_at)});
    if (entries.length >= 50000) break;
  }
  return entries.slice(0,50000);
}
