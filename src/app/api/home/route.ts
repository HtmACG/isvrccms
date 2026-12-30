import type { NextRequest } from 'next/server';
import { currentUser, ok, fail } from '@/lib/http';
import { loadHome } from '@/lib/home';
import { publicUser } from '@/lib/serialize';

export const dynamic = 'force-dynamic';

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
