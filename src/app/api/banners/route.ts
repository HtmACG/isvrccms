import { pageBanners } from '@/lib/public-widgets';
import type { NextRequest } from 'next/server';
import { fail, ok } from '@/lib/http';

export const dynamic = 'force-dynamic';

/** 分页轮播：论坛(home)/图文(explore)/文章(articles) 各自独立的运营位 */
export async function GET(request: NextRequest) {
  try {
    const page = new URL(request.url).searchParams.get('page') || 'home';
    return ok(await pageBanners(page));
  } catch (error) { return fail(error); }
}
