import type { NextRequest } from 'next/server';
import { query, one } from '@/lib/db';
import { currentUser, ok, fail } from '@/lib/http';
import { getSettings, siteInfo, footerInfo, featureInfo } from '@/lib/settings';
import { mapBanner, mapCategory, mapTag, publicUser } from '@/lib/serialize';
import { contentFromRow, contentSelect, hydrateTags } from '@/lib/content';
import { cacheWrap } from '@/lib/cache';

export const dynamic = 'force-dynamic';

/** 首页聚合了 10 条查询 + 5 次标签回填，是公开端最重的接口：整体缓存 20s */
const HOME_TTL = Number(process.env.CACHE_HOME_TTL || 20);

/** 与登录态无关的公共数据；viewer 在缓存之外单独拼，避免串号 */
async function loadHome() {
  const s = await getSettings();
  const [categories, tags, banners, featuredRows, feedRows, workRows, articleRows, hotRows, activeUsers, stats] = await Promise.all([
    query('SELECT * FROM categories WHERE status=1 ORDER BY sort,id'),
    query('SELECT * FROM tags ORDER BY is_hot DESC, post_count DESC LIMIT 12'),
    query('SELECT * FROM banners WHERE status=1 AND page=\'home\' ORDER BY sort,id'),
    query<any>(`${contentSelect} WHERE c.status='published' AND c.deleted_at IS NULL AND (c.visibility IS NULL OR c.visibility='' OR c.visibility='public') AND c.type IN ('post','video') ORDER BY c.is_pinned DESC, c.is_featured DESC, c.published_at DESC LIMIT 1`),
    query<any>(`${contentSelect} WHERE c.status='published' AND c.deleted_at IS NULL AND (c.visibility IS NULL OR c.visibility='' OR c.visibility='public') AND c.type IN ('post','video') ORDER BY c.is_pinned DESC, c.published_at DESC LIMIT 12`),
    query<any>(`${contentSelect} WHERE c.status='published' AND c.deleted_at IS NULL AND (c.visibility IS NULL OR c.visibility='' OR c.visibility='public') AND c.type='work' ORDER BY c.published_at DESC LIMIT 6`),
    query<any>(`${contentSelect} WHERE c.status='published' AND c.deleted_at IS NULL AND (c.visibility IS NULL OR c.visibility='' OR c.visibility='public') AND c.type='article' ORDER BY c.published_at DESC LIMIT 4`),
    query<any>(`${contentSelect} WHERE c.status='published' AND c.deleted_at IS NULL AND (c.visibility IS NULL OR c.visibility='' OR c.visibility='public') ORDER BY c.view_count DESC, c.like_count DESC LIMIT 5`),
    query<any>('SELECT id,username,nickname,avatar,fur_id,role,bio,last_active_at FROM users WHERE status=1 ORDER BY last_active_at DESC, id ASC LIMIT 5'),
    one<any>(`SELECT (SELECT COUNT(*) FROM users WHERE status=1) users, (SELECT COUNT(*) FROM contents WHERE status='published' AND deleted_at IS NULL) contents, (SELECT COUNT(*) FROM comments WHERE status='visible') comments`),
  ]);
  const [featured, feed, works, articles, hot] = await Promise.all([
    hydrateTags(featuredRows.map(contentFromRow)),
    hydrateTags(feedRows.map(contentFromRow)),
    hydrateTags(workRows.map(contentFromRow)),
    hydrateTags(articleRows.map(contentFromRow)),
    hydrateTags(hotRows.map(contentFromRow)),
  ]);
  return {
    site: siteInfo(s), footer: footerInfo(s), features: featureInfo(s),
    categories: categories.map(mapCategory), tags: tags.map(mapTag), banners: banners.map(mapBanner),
    featured: featured[0] || null, feed, works, articles, hot,
    users: activeUsers.map((u) => ({ ...publicUser(u), last_active_at: u.last_active_at })), stats,
    home: { heroTitle: s.home_hero_title || '', heroDesc: s.home_hero_desc || '', announcement: s.announcement || '' },
  };
}

export async function GET(request: NextRequest) {
  try {
    const [viewer, payload] = await Promise.all([
      currentUser(request),
      cacheWrap('home:payload', HOME_TTL, loadHome, ['home', 'content', 'settings', 'taxonomy']),
    ]);
    return ok({ ...payload, viewer: publicUser(viewer, true) });
  } catch (error) { return fail(error); }
}
