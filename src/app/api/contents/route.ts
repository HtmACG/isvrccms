import type { NextRequest } from 'next/server';
import { query, one } from '@/lib/db';
import { currentUser, fail, ok, pageParams, ApiError, hasPerm } from '@/lib/http';
import { contentFromRow, contentSelect, hydrateTags, visibilityWhere } from '@/lib/content';
import { publishContent } from '@/lib/content-service';
import { escapeLike } from '@/lib/sanitize';
import { cacheWrap } from '@/lib/cache';

export const dynamic = 'force-dynamic';

/** 列表缓存 TTL：内容有变动时由 cacheBump('content') 立即失效，这里只是兜底上限 */
const LIST_TTL = Number(process.env.CACHE_LIST_TTL || 15);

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
    // 状态筛选仅对持有 content 权限的后台角色开放：普通用户/匿名强制 published，
    // 否则 ?status=draft 能把全站草稿/待审内容翻出来
    const staff = await hasPerm(viewer, ['content:view', 'content:review']);
    const status = staff ? (url.searchParams.get('status') || 'published') : 'published';
    const where: string[] = ['c.deleted_at IS NULL'];
    const params: any[] = [];
    if (status !== 'all') { where.push('c.status=?'); params.push(status); }
    // 可见性：私密/仅关注者内容按观看者身份过滤（后台审核 bypass）
    const vis = visibilityWhere(viewer?.id ?? null, staff);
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
    const load = async () => {
      const rows = await query<any>(
        `SELECT x.*,
          EXISTS (SELECT 1 FROM likes l WHERE l.user_id=? AND l.target_type='content' AND l.target_id=x.id) liked,
          EXISTS (SELECT 1 FROM favorites f WHERE f.user_id=? AND f.content_id=x.id) favorited
         FROM (${contentSelect} WHERE ${whereSql}) x
         ORDER BY ${order.replaceAll('c.', 'x.')} LIMIT ? OFFSET ?`,
        [viewerId, viewerId, ...params, limit, offset],
      );
      const count = await one<{ c: number }>(`SELECT COUNT(*) c FROM (${contentSelect} WHERE ${whereSql}) x`, params);
      const items = await hydrateTags(rows.map(contentFromRow));
      return { items, total: count?.c || 0 };
    };
    // 登录态带 liked/favorited 个性化字段，不能共享；匿名访问按「全部查询参数」作为缓存键
    const cacheKey = `contents:list:${[...url.searchParams.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join('&')}`;
    const data = viewer ? await load() : await cacheWrap(cacheKey, LIST_TTL, load, ['content']);
    const total = data.total;
    return ok({ items: data.items, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)), hasMore: page * limit < total } });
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