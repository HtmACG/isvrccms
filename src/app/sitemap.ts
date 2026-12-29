import { visibilityWhere } from '@/lib/content';
import type { MetadataRoute } from 'next';
import { query } from '@/lib/db';
import { getSettings } from '@/lib/settings';
import { parsePageConfig } from '@/lib/pages';

// 必须运行时渲染：构建期数据库不可达，静态预渲染会把 localhost 固化进 sitemap
export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // 页面管理改过路径后，sitemap 也要跟着改，否则搜索引擎收录的是一堆已经不存在的地址。
  // 只收「开放中的静态页」，详情页仍按数据单独拼。
  const settings = await getSettings().catch(() => null);
  // 域名优先用后台「站点设置」的站点网址，其次环境变量，杜绝硬编码 localhost 泄露到公网
  const BASE = String(settings?.site_url || '').trim().replace(/\/+$/, '')
    || process.env.SITE_URL
    || process.env.NEXT_PUBLIC_SITE_URL
    || 'http://localhost:4300';
  const pages = settings ? parsePageConfig(settings.page_config, settings.home_page) : null;
  const staticPaths = pages
    ? ['explore', 'articles', 'videos']
        .filter((k) => pages[k]?.enabled !== false)
        .map((k) => pages[k].path)
    : ['/explore', '/videos', '/articles'];

  const statics: MetadataRoute.Sitemap = ['/', ...staticPaths, '/search', '/faq', '/links'].map((p) => ({
    url: `${BASE}${p}`,
    lastModified: new Date(),
    changeFrequency: 'daily',
    priority: p === '/' ? 1 : 0.7,
  }));
  try {
    const rows = await query<{ id: number; type: string; slug: string; updated_at: string }>(
      `SELECT id,type,slug,updated_at FROM contents c WHERE c.status='published' AND c.deleted_at IS NULL AND ${visibilityWhere(null).sql} ORDER BY updated_at DESC LIMIT 500`,
    );
    const path = (r: { id: number; type: string; slug: string }) =>
      r.type === 'work' ? `/work/${r.id}` : r.type === 'video' ? `/video/${r.id}` : r.type === 'article' ? `/article/${r.slug || r.id}` : `/detail/${r.id}`;
    return [...statics, ...rows.map((r) => ({ url: `${BASE}${path(r)}`, lastModified: new Date(r.updated_at), changeFrequency: 'weekly' as const, priority: 0.6 }))];
  } catch {
    return statics;
  }
}