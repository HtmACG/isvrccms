import { cacheWrap } from '@/lib/cache';
import { publicSiteInit } from '@/lib/site-init';
import type { NextRequest } from 'next/server';
import { query, one } from '@/lib/db';
import { currentUser, fail, ok, pageParams, ApiError } from '@/lib/http';
import { contentFromRow, cardSelect, hydrateTags, visibilityWhere } from '@/lib/content';
import { publishContent } from '@/lib/content-service';
import { escapeLike } from '@/lib/sanitize';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const url = new URL(request.url);
    const { page, limit, offset } = pageParams(url, 12);
    const type = url.searchParams.get('type') || 'all';
    const category = url.searchParams.get('category');
    const board = url.searchParams.get('board');
    const tag = url.searchParams.get('tag');
    const q = (url.searchParams.get('q') || '').trim();
    const sort = url.searchParams.get('sort') || 'latest';
    const author = url.searchParams.get('author');
    const feed = url.searchParams.get('feed');
    const viewer = await currentUser(request);
    const status = 'published';
    const where: string[] = ['c.deleted_at IS NULL', 'c.status=?'];
    const params: any[] = [status];
    const vis = visibilityWhere(viewer?.id ?? null, false);
    where.push(vis.sql); params.push(...vis.params);
    if (type !== 'all') { where.push('c.type=?'); params.push(type); }
    if (category) { where.push('cat.slug=?'); params.push(category); }
    if (board) { where.push('EXISTS (SELECT 1 FROM forum_boards fb WHERE fb.id=c.board_id AND fb.slug=?)'); params.push(board); }
    if (tag) { where.push('EXISTS (SELECT 1 FROM content_tags ct JOIN tags t ON t.id=ct.tag_id WHERE ct.content_id=c.id AND t.slug=?)'); params.push(tag); }
    if (author) { where.push('u.username=?'); params.push(author); }
    if (feed === 'following') {
      if (!viewer) where.push('1=0');
      else { where.push("c.user_id IN (SELECT target_id FROM follows WHERE follower_id=? AND target_type='user')"); params.push(viewer.id); }
    }
    if (feed === 'subscribed') {
      if (!viewer) where.push('1=0');
      else { where.push("c.board_id IN (SELECT target_id FROM follows WHERE follower_id=? AND target_type='board')"); params.push(viewer.id); }
    }
    if (url.searchParams.get('featured') === '1') where.push('c.is_featured=1');
    if (q) { where.push('(c.title LIKE ? OR c.summary LIKE ? OR c.content LIKE ?)'); params.push(`%${escapeLike(q)}%`, `%${escapeLike(q)}%`, `%${escapeLike(q)}%`); }
    const whereSql = where.join(' AND ');
    const order = sort === 'hot' ? 'c.is_pinned DESC, c.view_count DESC, c.like_count DESC' : sort === 'liked' ? 'c.is_pinned DESC, c.like_count DESC, c.created_at DESC' : 'c.is_pinned DESC, c.published_at DESC, c.created_at DESC';
    const viewerId = viewer?.id || 0;
    const joins = 'FROM contents c JOIN users u ON u.id=c.user_id' +
      (category ? ' LEFT JOIN categories cat ON cat.id=c.category_id' : '');
    // Only cache counts, never viewer-specific flags or the visibility decision.
    const countRows = () => one<{ c: number }>('SELECT COUNT(*) c ' + joins + ' WHERE ' + whereSql, params);
    async function publicCount() {
      if (viewer || author || q || feed || board || (category && tag) ||
          !['all','article','post','work','video'].includes(type)) return countRows();
      if (category || tag) {
        const init = await publicSiteInit();
        if (category && !init.categories.some(c => c.slug === category)) return countRows();
        if (tag && !init.tags.some(t => t.slug === tag)) return countRows();
      }
      const key = JSON.stringify([type, category || '', tag || '', url.searchParams.get('featured') === '1']);
      return cacheWrap('list:count:' + key, 30, countRows, ['content','taxonomy']);
    }
    const [rows, count] = await Promise.all([
      query<any>(`SELECT x.*,
          EXISTS (SELECT 1 FROM likes l WHERE l.user_id=? AND l.target_type='content' AND l.target_id=x.id) liked,
          EXISTS (SELECT 1 FROM favorites f WHERE f.user_id=? AND f.content_id=x.id) favorited
        FROM (${cardSelect} WHERE ${whereSql} ORDER BY ${order}, c.id DESC LIMIT ? OFFSET ?) x
        ORDER BY ${order.replaceAll('c.', 'x.')}, x.id DESC`,
        [viewerId, viewerId, ...params, limit, offset]),
      publicCount(),
    ]);
    const items = await hydrateTags(rows.map(contentFromRow));
    const total = count?.c || 0;
    return ok({ items, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)), hasMore: page * limit < total } });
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