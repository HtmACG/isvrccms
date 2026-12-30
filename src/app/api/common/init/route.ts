import { visibilityWhere } from '@/lib/content';
import type { NextRequest } from 'next/server';
import { query, one } from '@/lib/db';
import { currentUser, ok, fail } from '@/lib/http';
import { bannerLayouts, getSettings, siteInfo, footerInfo, featureInfo, blocksInfo, navBadgesInfo, navInfo, uploadInfo, customCodeInfo, pagesInfo, fontInfo } from '@/lib/settings';
import { mapBanner, mapCategory, mapTag, publicUser } from '@/lib/serialize';
import { cacheWrap } from '@/lib/cache';
import { cleanHtml } from '@/lib/sanitize';

export const dynamic = 'force-dynamic';

/** 首屏引导接口：每个页面加载都会打一次，公共部分整体缓存，user 单独拼 */
const INIT_TTL = Number(process.env.CACHE_INIT_TTL || 30);

async function loadInit() {
  const s = await getSettings();
  const [categories, tags, banners, counts] = await Promise.all([
    query('SELECT * FROM categories WHERE status = 1 ORDER BY sort, id'),
    query('SELECT * FROM tags ORDER BY is_hot DESC, post_count DESC LIMIT 20'),
    query("SELECT * FROM banners WHERE status = 1 AND position = 'home' ORDER BY sort, id"),
    one<{ users: number; posts: number; works: number; articles: number; videos: number }>(
      `SELECT
        (SELECT COUNT(*) FROM users WHERE status=1) users,
        (SELECT COUNT(*) FROM contents c WHERE ${visibilityWhere(null).sql} AND type='post' AND status='published' AND deleted_at IS NULL) posts,
        (SELECT COUNT(*) FROM contents c WHERE ${visibilityWhere(null).sql} AND type='work' AND status='published' AND deleted_at IS NULL) works,
        (SELECT COUNT(*) FROM contents c WHERE ${visibilityWhere(null).sql} AND type='article' AND status='published' AND deleted_at IS NULL) articles,
        (SELECT COUNT(*) FROM contents c WHERE ${visibilityWhere(null).sql} AND type='video' AND status='published' AND deleted_at IS NULL) videos`,
    ),
  ]);
  return {
    bannerLayouts: bannerLayouts(s),
    site: siteInfo(s),
    footer: footerInfo(s),
    home: {
      heroTitle: s.home_hero_title || '欢迎来到 InkCharmSeerPro',
      heroDesc: s.home_hero_desc || '',
      announcement: s.announcement || '',
    },
    features: featureInfo(s),
    upload: uploadInfo(s),
    blocks: blocksInfo(s),
    navBadges: navBadgesInfo(s),
    // 导航栏设置：自定义文字/图标/URL 与嵌套子项；未保存过时由页面配置生成旧版默认导航
    nav: navInfo(s),
    // 页面管理：路径 / 启用 / 首页。前台导航、首页内容切换、禁用拦截都读这一份
    pages: pagesInfo(s),
    // 前台字体：已解析成可直接写进 CSS 的完整值，客户端只负责 setProperty
    font: fontInfo(s),
    // 协议 HTML 输出前再净化一次：兜底历史脏数据（保存层已净化，渲染层 dangerouslySetInnerHTML 双保险）
    agreement: { service: cleanHtml(s.agreement_service || ''), privacy: cleanHtml(s.agreement_privacy || ''), rules: cleanHtml(s.agreement_rules || ''), cancel: cleanHtml(s.agreement_cancel || '') },
    customCode: customCodeInfo(s),
    categories: categories.map(mapCategory),
    tags: tags.map(mapTag),
    banners: banners.map(mapBanner),
    stats: counts || { users: 0, posts: 0, works: 0, articles: 0, videos: 0 },
  };
}

export async function GET(request: NextRequest) {
  try {
    const [user, init] = await Promise.all([
      currentUser(request),
      cacheWrap('common:init', INIT_TTL, loadInit, ['settings', 'taxonomy', 'content']),
    ]);
    return ok({ ...init, user: publicUser(user, true) });
  } catch (error) { return fail(error); }
}
