import { cacheWrap } from '@/lib/cache';
import type { NextRequest } from 'next/server';
import { query, one } from '@/lib/db';
import { currentUser, ok, fail } from '@/lib/http';
import { getSettings, siteInfo, footerInfo, featureInfo } from '@/lib/settings';
import { mapBanner, mapCategory, mapTag, publicUser } from '@/lib/serialize';
import { contentFromRow, contentSelect, cardSelect, hydrateTags, visibilityWhere } from '@/lib/content';

export const dynamic = 'force-dynamic';

const published = "c.status='published' AND c.deleted_at IS NULL AND " + visibilityWhere(null).sql;

// 首屏正文列表由 /contents 独立分页。保留原聚合接口供已有调用方使用。
async function loadHome(widgets: boolean) {
  const select = widgets ? cardSelect : contentSelect;
  const [tags, banners, works, hot, stats, featured, feed, articles] = await Promise.all([
    cacheWrap('home:tags',60,() => query('SELECT * FROM tags ORDER BY is_hot DESC, post_count DESC LIMIT 12'),['taxonomy']),
    cacheWrap('home:banners',120,() => query("SELECT * FROM banners WHERE status=1 AND page='home' ORDER BY sort,id"),['taxonomy']),
    query<any>(select + " WHERE " + published + " AND c.type='work' ORDER BY c.published_at DESC,c.id DESC LIMIT 6"),
    query<any>(select + " WHERE " + published + " ORDER BY c.view_count DESC,c.like_count DESC,c.id DESC LIMIT 5"),
    cacheWrap('home:total',30,() => one<any>("SELECT COUNT(*) contents FROM contents c WHERE " + published),['content']),
    widgets ? [] : query<any>(select + " WHERE " + published + " AND c.type IN ('post','video') ORDER BY c.is_pinned DESC,c.is_featured DESC,c.published_at DESC,c.id DESC LIMIT 1"),
    widgets ? [] : query<any>(select + " WHERE " + published + " AND c.type IN ('post','video') ORDER BY c.is_pinned DESC,c.published_at DESC,c.id DESC LIMIT 12"),
    widgets ? [] : query<any>(select + " WHERE " + published + " AND c.type='article' ORDER BY c.published_at DESC,c.id DESC LIMIT 4"),
  ]);
  const [workCards, hotCards, featuredCards, feedCards, articleCards] =
    [works, hot, featured, feed, articles].map(rows => rows.map(contentFromRow));
  await hydrateTags([...workCards, ...hotCards, ...featuredCards, ...feedCards, ...articleCards]);
  const common = { tags: tags.map(mapTag), banners: banners.map(mapBanner), works: workCards, hot: hotCards, stats };
  if (widgets) return common;

  const [s,categories,activeUsers,totals] = await Promise.all([
    getSettings(),
    query('SELECT * FROM categories WHERE status=1 ORDER BY sort,id'),
    query<any>('SELECT id,username,nickname,avatar,fur_id,role,bio,last_active_at FROM users WHERE status=1 ORDER BY last_active_at DESC, id ASC LIMIT 5'),
    one<any>("SELECT (SELECT COUNT(*) FROM users WHERE status=1) users, COUNT(*) comments FROM comments cm JOIN contents c ON c.id=cm.content_id WHERE cm.status='visible' AND " + published),
  ]);
  return {
    site: siteInfo(s), footer: footerInfo(s), features: featureInfo(s),
    ...common, categories: categories.map(mapCategory),
    featured: featuredCards[0] || null, feed: feedCards, articles: articleCards,
    users: activeUsers.map((u) => ({ ...publicUser(u), last_active_at: u.last_active_at })), stats: { ...stats, ...totals },
    home: { heroTitle: s.home_hero_title || '', heroDesc: s.home_hero_desc || '', announcement: s.announcement || '' },
  };
}

export async function GET(request: NextRequest) {
  try {
    if (request.nextUrl.searchParams.get('view') === 'widgets') return ok(await loadHome(true));
    const [viewer, payload] = await Promise.all([
      currentUser(request),
      loadHome(false),
    ]);
    return ok({ ...payload, viewer: publicUser(viewer, true) });
  } catch (error) { return fail(error); }
}
