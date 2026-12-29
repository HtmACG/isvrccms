import type { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { currentUser, ok, fail } from '@/lib/http';
import { contentFromRow, cardSelect, hydrateTags, visibilityWhere } from '@/lib/content';
import { mapTag, publicUser } from '@/lib/serialize';
import { escapeLike } from '@/lib/sanitize';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const url = new URL(request.url);
    const q = (url.searchParams.get('q') || '').trim();
    if (!q) return ok({ contents: [], users: [], tags: [] });
    const like = `%${escapeLike(q)}%`;
    const viewer = await currentUser(request);
    // 沿用前台可见范围。正文仍可匹配关键词，但不作为列表数据传输。
    const vis = visibilityWhere(viewer?.id ?? null, false);
    const rows = await query<any>(`${cardSelect} WHERE c.status='published' AND c.deleted_at IS NULL AND ${vis.sql} AND (c.title LIKE ? OR c.summary LIKE ? OR c.content LIKE ?) ORDER BY c.view_count DESC, c.id DESC LIMIT 20`, [...vis.params, like, like, like]);
    const users = await query('SELECT id,username,nickname,avatar,fur_id,role,bio FROM users WHERE status=1 AND (username LIKE ? OR nickname LIKE ? OR bio LIKE ?) LIMIT 10', [like, like, like]);
    const tags = await query('SELECT * FROM tags WHERE name LIKE ? OR slug LIKE ? LIMIT 10', [like, like]);
    return ok({ q, contents: await hydrateTags(rows.map(contentFromRow)), users: users.map((u) => publicUser(u)), tags: tags.map(mapTag) });
  } catch (error) { return fail(error); }
}