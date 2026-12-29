import type { NextRequest } from 'next/server';
import { one, query } from '@/lib/db';
import { currentUser, ok, fail } from '@/lib/http';
import { contentFromRow, cardSelect, hydrateTags, visibilityWhere } from '@/lib/content';
import { mapTag, publicUser } from '@/lib/serialize';
import { escapeLike } from '@/lib/sanitize';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const params = new URL(request.url).searchParams;
    const q = (params.get('q') || '').trim();
    if (!q) return ok({ contents: [], users: [], tags: [] });
    const like = `%${escapeLike(q)}%`;
    const tab = params.get('tab');
    const kind = params.get('kind');
    const sort = params.get('sort');
    const requested = Number(params.get('page'));
    const limit = 20;

    // 单独查询当前标签页。未指定 tab 的旧调用方仍可一次取回三类结果。
    const usersWhere = 'FROM users WHERE status=1 AND (username LIKE ? OR nickname LIKE ? OR bio LIKE ?)';
    const tagsWhere = 'FROM tags WHERE name LIKE ? OR slug LIKE ?';
    const users = async (size: number, offset: number) => {
      const rows = await query(`SELECT id,username,nickname,avatar,fur_id,role,bio ${usersWhere} ORDER BY id DESC LIMIT ? OFFSET ?`, [like, like, like, size, offset]);
      return rows.map(row => publicUser(row));
    };
    const tags = async (size: number, offset: number) => {
      const rows = await query(`SELECT * ${tagsWhere} ORDER BY id DESC LIMIT ? OFFSET ?`, [like, like, size, offset]);
      return rows.map(mapTag);
    };
    async function paginate(where: string, values: unknown[]) {
      const row = await one<{ total: number }>('SELECT COUNT(*) total ' + where, values);
      const total = Number(row?.total || 0);
      const totalPages = Math.max(1, Math.ceil(total / limit));
      const page = Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, totalPages) : 1;
      return { pagination: { page, totalPages, total }, offset: (page - 1) * limit };
    }
    if (tab === 'users') {
      const { pagination, offset } = await paginate(usersWhere, [like, like, like]);
      return ok({ q, contents: [], users: await users(limit, offset), tags: [], pagination });
    }
    if (tab === 'tags') {
      const { pagination, offset } = await paginate(tagsWhere, [like, like]);
      return ok({ q, contents: [], users: [], tags: await tags(limit, offset), pagination });
    }

    const viewer = await currentUser(request);
    const vis = visibilityWhere(viewer?.id ?? null, false);
    const values = [...vis.params, like, like, like];
    let where = `WHERE c.status='published' AND c.deleted_at IS NULL AND ${vis.sql}
      AND (c.title LIKE ? OR c.summary LIKE ? OR c.content LIKE ?)`;
    if (kind && ['article', 'video', 'work', 'post'].includes(kind)) {
      where += ' AND c.type=?';
      values.push(kind);
    }
    const order = sort === 'new' ? 'COALESCE(c.published_at,c.created_at)' : sort === 'hot' ? 'c.like_count' : 'c.view_count';
    const { pagination, offset } = await paginate('FROM contents c ' + where, values);
    const rows = pagination.total ? await query(`${cardSelect} ${where} ORDER BY ${order} DESC, c.id DESC LIMIT ? OFFSET ?`, [...values, limit, offset]) : [];
    const contents = await hydrateTags(rows.map(contentFromRow));
    if (tab === 'contents') return ok({ q, contents, users: [], tags: [], pagination });
    const [authors, topics] = await Promise.all([users(10, 0), tags(10, 0)]);
    return ok({ q, contents, users: authors, tags: topics, pagination });
  } catch (error) { return fail(error); }
}
