import type { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { fail, ok } from '@/lib/http';
import { mapBanner } from '@/lib/serialize';
import { cacheWrap } from '@/lib/cache';

export const dynamic = 'force-dynamic';

/** 分页轮播：论坛(home)/图文(explore)/文章(articles) 各自独立的运营位 */
export async function GET(request: NextRequest) {
  try {
    const page = new URL(request.url).searchParams.get('page') || 'home';
    if (!['home', 'explore', 'articles'].includes(page)) return ok([]);
    const banners = await cacheWrap(`banners:${page}`, 120, async () => {
      const rows = await query<any>('SELECT * FROM banners WHERE status=1 AND page=? ORDER BY sort,id', [page]);
      return rows.map(mapBanner);
    }, ['taxonomy']);
    return ok(banners);
  } catch (error) { return fail(error); }
}
