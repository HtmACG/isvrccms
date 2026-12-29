import { getSettings } from '@/lib/settings';
import { parsePageConfig } from '@/lib/pages';
import { visibilityWhere } from '@/lib/content';
import type { NextRequest } from 'next/server';
import { one } from '@/lib/db';
import { requireAdmin, ok, fail } from '@/lib/http';

export const dynamic = 'force-dynamic';

const STATIC_PAGES: Record<string, string> = {
  home: '/',
  articles: '/articles',
  explore: '/explore',
  videos: '/videos',
};

/**
 * 后台「前台预览」：把模块化页面 key 解析成可访问的前台地址。
 * 动态路由（文章/图文/详情/分类/标签）取一条已发布数据作为样例。
 */
export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const page = new URL(request.url).searchParams.get('page') || 'home';

    if (page === 'article') {
      const row = await one<{ slug: string }>(`SELECT slug FROM contents c WHERE type='article' AND status='published' AND deleted_at IS NULL AND ${visibilityWhere(null).sql} ORDER BY is_pinned DESC, id DESC LIMIT 1`);
      return ok({ url: row?.slug ? `/article/${row.slug}` : '/articles' });
    }
    if (page === 'work') {
      const row = await one<{ id: number }>(`SELECT id FROM contents c WHERE type='work' AND status='published' AND deleted_at IS NULL AND ${visibilityWhere(null).sql} ORDER BY id DESC LIMIT 1`);
      return ok({ url: row ? `/work/${row.id}` : '/explore' });
    }
    if (page === 'detail') {
      const post = await one<{ id: number }>(`SELECT id FROM contents c WHERE type='post' AND status='published' AND deleted_at IS NULL AND ${visibilityWhere(null).sql} ORDER BY id DESC LIMIT 1`);
      if (post) return ok({ url: `/detail/${post.id}` });
      const video = await one<{ id: number }>(`SELECT id FROM contents c WHERE type='video' AND status='published' AND deleted_at IS NULL AND ${visibilityWhere(null).sql} ORDER BY id DESC LIMIT 1`);
      return ok({ url: video ? `/video/${video.id}` : '/' });
    }
    if (page === 'category') {
      const row = await one<{ slug: string }>('SELECT slug FROM categories WHERE status=1 ORDER BY sort,id LIMIT 1');
      return ok({ url: row?.slug ? `/category/${row.slug}` : '/' });
    }
    if (page === 'tag') {
      const row = await one<{ id: number }>('SELECT id FROM tags ORDER BY is_hot DESC, id DESC LIMIT 1');
      return ok({ url: row ? `/tag/${row.id}` : '/' });
    }
    const pages = parsePageConfig((await getSettings()).page_config);
    return ok({ url: pages[page]?.path || STATIC_PAGES[page] || '/' });
  } catch (error) { return fail(error); }
}
