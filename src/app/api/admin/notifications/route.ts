import type { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { requireAdmin, ok, fail } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request, 'notify:view');
    const rows = await query<any>(
      `SELECT n.*, u.nickname, u.username FROM notifications n LEFT JOIN users u ON u.id=n.user_id ORDER BY n.id DESC LIMIT 100`,
    );
    return ok(rows);
  } catch (error) { return fail(error); }
}
