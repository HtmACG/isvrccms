import { contentFromRow, hydrateTags, profileCardSelect, visibilityWhere } from './content';
import { one, query } from './db';
import { bad } from './http';

export const profileTabs = ['posts', 'works', 'articles', 'replies', 'liked', 'favorites'] as const;
export type ProfileTab = typeof profileTabs[number];
type List = ProfileTab | 'contents' | 'history';

// 排序列和连接表只来自固定列表。计数和卡片共用可见性条件。
export function profileLists(owner: number, viewer: number | null) {
  const vis = visibilityWhere(viewer);
  const params = [owner, ...vis.params];
  const visible = `c.status='published' AND c.deleted_at IS NULL AND ${vis.sql}`;
  const published = `WHERE c.user_id=? AND ${visible}`;
  const sources = {
    contents: published,
    posts: published + " AND c.type IN ('post','video')",
    works: published + " AND c.type='work'",
    articles: published + " AND c.type='article'",
    replies: `JOIN comments r ON r.content_id=c.id WHERE r.user_id=? AND r.status='visible' AND ${visible}`,
    liked: `JOIN likes r ON r.target_type='content' AND r.target_id=c.id WHERE r.user_id=? AND ${visible}`,
    favorites: `JOIN favorites r ON r.content_id=c.id WHERE r.user_id=? AND ${visible}`,
    history: `JOIN view_history r ON r.content_id=c.id WHERE r.user_id=? AND ${visible}`,
  };

  async function page(type: List, sp: URLSearchParams, defaultLimit = 20) {
    const limit = Number(sp.get('limit') ?? defaultLimit);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50) throw bad('无效分页大小');
    const linked = type === 'replies' || type === 'liked' || type === 'favorites' || type === 'history';
    const time = type === 'history' ? 'r.viewed_at' : linked ? 'r.created_at' : 'COALESCE(c.published_at,c.created_at)';
    const key = linked ? 'r.id' : 'c.id';
    const cursor = sp.get('cursor');
    let before = '';
    const args = [...params];
    if (cursor) {
      const match = /^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\|([1-9]\d{0,19})$/.exec(cursor);
      if (!match || !Number.isFinite(Date.parse(match[1].replace(' ', 'T') + 'Z'))) throw bad('无效分页参数');
      before = ` AND (${time} < ? OR (${time} = ? AND ${key} < ?))`;
      args.push(match[1], match[1], match[2]);
    }
    const fields = type === 'replies'
      ? 'SELECT r.id,r.content,r.created_at,r.content_id,c.title content_title,c.type content_type,c.slug FROM contents c'
      : profileCardSelect(time, key);
    const rows = await query<any>(
      `${fields} ${sources[type]}${before} ORDER BY ${time} DESC,${key} DESC LIMIT ?`,
      [...(type === 'replies' ? [] : [viewer, viewer]), ...args, limit + 1],
    );
    const last = rows[limit - 1];
    const nextCursor = rows.length > limit
      ? (type === 'replies' ? last.created_at + '|' + last.id : last.sort_time + '|' + last.sort_id)
      : null;
    const slice = rows.slice(0, limit);
    const items = type === 'replies' ? slice : await hydrateTags(slice.map(contentFromRow));
    return { items, nextCursor };
  }

  async function totals(showPosts: boolean, showLiked: boolean, showFavorites: boolean) {
    // 帖子、图文、文章和获赞同时汇总。已隐藏的互动列表不参与计数。
    const values: unknown[] = [];
    function count(type: 'liked' | 'favorites' | 'replies') {
      values.push(...params);
      return `(SELECT COUNT(*) FROM contents c ${sources[type]})`;
    }
    const row = await one<{
      posts: number; works: number; articles: number; replies: number;
      liked: number | null; favorites: number | null; likes: string | number;
    }>(
      `SELECT
        ${count('replies')} replies,
        ${showLiked ? count('liked') : 'NULL'} liked,
        ${showFavorites ? count('favorites') : 'NULL'} favorites,
        COUNT(CASE WHEN c.type IN ('post','video') THEN 1 END) posts,
        COUNT(CASE WHEN c.type='work' THEN 1 END) works,
        COUNT(CASE WHEN c.type='article' THEN 1 END) articles,
        COALESCE(SUM(c.like_count),0) likes
       FROM contents c ${published} ${showPosts ? '' : 'AND 1=0'}`,
      [...values, ...params],
    );
    if (!row) throw new Error('未能汇总主页内容');
    const { posts, works, articles, replies, liked, favorites } = row;
    return { counts: { posts, works, articles, replies, liked, favorites }, likes: Number(row.likes) };
  }
  return { page, totals };
}
