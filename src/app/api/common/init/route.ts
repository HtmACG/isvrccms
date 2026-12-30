import { publicSiteInit } from '@/lib/site-init';
import { currentUser, ok, fail } from '@/lib/http';
import { publicUser } from '@/lib/serialize';
import type { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const [user, init] = await Promise.all([
      currentUser(request),
      publicSiteInit(),
    ]);
    return ok({ ...init, user: publicUser(user, true) });
  } catch (error) { return fail(error); }
}
