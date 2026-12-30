import { listContent } from '@/lib/content-list';
import type { NextRequest } from 'next/server';
import { currentUser, fail, ok, ApiError } from '@/lib/http';
import { publishContent } from '@/lib/content-service';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    return ok(await listContent(new URL(request.url), await currentUser(request)));
  } catch (error) { return fail(error); }
}

export async function POST(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const body = await request.json();
    const { item, message } = await publishContent(request, viewer, body, 'web');
    return ok(item, message, 201);
  } catch (error) { return fail(error); }
}