import type { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { requireAdmin, ok, fail } from '@/lib/http';

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request, 'vote:view');
    const rows = await query<any>(
      `SELECT v.*, c.title content_title,
        (SELECT COUNT(*) FROM vote_options o WHERE o.vote_id=v.id) option_count,
        (SELECT COALESCE(SUM(o.vote_count),0) FROM vote_options o WHERE o.vote_id=v.id) total_votes
       FROM votes v JOIN contents c ON c.id=v.content_id ORDER BY v.created_at DESC`,
    );
    return ok(rows);
  } catch (error) { return fail(error); }
}
