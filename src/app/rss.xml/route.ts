import { visibilityWhere } from '@/lib/content';
import { query } from '@/lib/db';
import { getSettings, siteInfo } from '@/lib/settings';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export async function GET() {
  const site = siteInfo(await getSettings());
  // 站点地址：后台「站点信息 → 站点地址」优先，其次环境变量
  const BASE = (site.url || process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:4300').replace(/\/+$/, '');
  let items: { id: number; type: string; slug: string; title: string | null; summary: string | null; published_at: string | null; created_at: string }[] = [];
  try {
    items = await query(
      `SELECT id,type,slug,title,summary,published_at,created_at FROM contents c WHERE c.status='published' AND c.deleted_at IS NULL AND ${visibilityWhere(null).sql} ORDER BY COALESCE(published_at,created_at) DESC LIMIT 20`,
    );
  } catch { /* db unavailable: empty feed */ }
  const path = (r: { id: number; type: string; slug: string }) =>
    r.type === 'work' ? `/work/${r.id}` : r.type === 'video' ? `/video/${r.id}` : r.type === 'article' ? `/article/${r.slug || r.id}` : `/detail/${r.id}`;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${esc(site.name)}</title>
<link>${esc(BASE)}</link>
<description>${esc(site.slogan || site.description || site.name)}</description>
<language>zh-CN</language>
<atom:link href="${BASE}/rss.xml" rel="self" type="application/rss+xml"/>
${items.map((r) => `<item>
<title>${esc(r.title || '未命名内容')}</title>
<link>${esc(BASE)}${esc(path(r))}</link>
<guid isPermaLink="true">${BASE}${esc(path(r))}</guid>
<description>${esc(r.summary || '')}</description>
<pubDate>${new Date(r.published_at || r.created_at).toUTCString()}</pubDate>
</item>`).join('\n')}
</channel>
</rss>`;
  return new Response(xml, { headers: { 'content-type': 'application/rss+xml; charset=utf-8', 'cache-control': 'no-store' } });
}