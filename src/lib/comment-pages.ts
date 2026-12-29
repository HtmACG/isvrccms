import { one, query } from './db';
import { bad } from './http';
import { mapComment } from './serialize';
import type { Comment } from './types';

const visible = "c.status='visible' AND c.content_id=?";
const author = `SELECT c.*, u.username,u.nickname,u.avatar,u.role,u.fur_id,ru.nickname reply_to,
  EXISTS(SELECT 1 FROM cert_applications ca WHERE ca.user_id=c.user_id AND ca.status='approved') certified,
  EXISTS(SELECT 1 FROM comment_likes cl WHERE cl.comment_id=c.id AND cl.user_id=?) liked,
  (SELECT COUNT(*) FROM comments r WHERE r.parent_id=c.id AND r.content_id=c.content_id AND r.status='visible') children
  FROM comments c JOIN users u ON u.id=c.user_id LEFT JOIN users ru ON ru.id=c.reply_to_id`;

// 隐藏或删除父评论后，仍可见的回复作为独立评论展示。
const root = `NOT EXISTS(SELECT 1 FROM comments p WHERE p.id=c.parent_id AND p.content_id=c.content_id AND p.status='visible')`;

function positive(value: string | null, fallback: number) {
  if (value === null) return fallback;
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1) throw bad('无效评论参数');
  return n;
}

// 仅直接定位时上溯可见父链，避免逐页下载到目标位置。
async function thread(content: number, target: number) {
  const path: number[] = [];
  while (target && path.length < 5 && !path.includes(target)) {
    const row = await one<{ parent_id: number | null }>(
      `SELECT c.parent_id FROM comments c WHERE ${visible} AND c.id=?`, [content, target]);
    if (!row) break;
    path.unshift(target);
    target = row.parent_id ?? 0;
  }
  return path;
}

export async function commentPage(content: number, viewer: number, sp: URLSearchParams) {
  const limit = positive(sp.get('limit'), 20);
  if (limit > 50) throw bad('无效分页大小');
  const parent = positive(sp.get('parent'), 0);
  const sort = sp.get('sort');
  const hot = sort === 'hot';
  const desc = sort === 'new';
  const order = (hot ? 'c.like_count DESC,' : '') + (desc ? 'c.created_at DESC,c.id DESC' : 'c.created_at,c.id');
  const cursor = sp.get('cursor');
  const path = cursor || parent ? [] : await thread(content, positive(sp.get('target'), 0));
  const args: unknown[] = [viewer, content];
  let where = parent ? 'c.parent_id=?' : root;
  if (parent) {
    if (!await one(`SELECT id FROM comments c WHERE ${visible} AND c.id=?`, [content, parent])) throw bad('回复目标不存在');
    args.push(parent);
  }

  // 游标同时记录已提前展示的目标。同秒、同赞数用编号打破平局。
  let skip = path[0] || 0;
  if (cursor) {
    const parts = /^(\d{1,16})\|(\d{1,10})\|(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\|(\d{1,16})$/.exec(cursor);
    if (!parts || !Number.isFinite(Date.parse(parts[3].replace(' ', 'T') + 'Z'))) throw bad('无效评论游标');
    const [, pin, likes, time, id] = parts;
    skip = Number(pin);
    if (skip) { where += ' AND c.id<>?'; args.push(skip); }
    if (id !== '0') {
      const sign = desc ? '<' : '>';
      const after = `(c.created_at${sign}? OR (c.created_at=? AND c.id${sign}?))`;
      where += hot ? ` AND (c.like_count<? OR (c.like_count=? AND ${after}))` : ' AND ' + after;
      if (hot) args.push(likes, likes);
      args.push(time, time, id);
    }
  }
  function next(last: Comment, pin: number) {
    return [pin, last.like_count, last.created_at, last.id === pin ? 0 : last.id].join('|');
  }
  const rows = await query<any>(
    `${author} WHERE ${visible} AND ${where} ORDER BY ${path.length ? '(c.id=?) DESC,' : ''}${order} LIMIT ?`,
    [...args, ...path.slice(0, 1), limit + 1]);
  const item = (r: any) => mapComment({ ...r, user: { ...r, id: r.user_id } });
  const items = rows.slice(0, limit).map(item);
  const nextCursor = rows.length > limit ? next(items[limit - 1], skip) : null;
  const count = parent ? null : await one<{ n: number }>(`SELECT COUNT(*) n FROM comments c WHERE ${visible}`, [content]);

  // 按层批量取回复。整页最多预取 40 条，单个大讨论也不会拉取全部正文。
  let left = 40;
  let level = items;
  let source = rows;
  for (let depth = 1; level.length; depth++) {
    const parents = new Map(level.filter((_, i) => source[i].children > 0).map(c => [c.id, c]));
    if (!parents.size) break;
    const pin = path[depth];
    const take = Math.max(0, left - Math.max(0, path.length - depth - 1));
    const children = take ? await query<any>(
      `${author} WHERE ${visible} AND c.parent_id IN (?) ORDER BY ${pin ? '(c.id=?) DESC,' : ''}${order} LIMIT ?`,
      [viewer, content, [...parents.keys()], ...(pin ? [pin] : []), take]) : [];
    const replies = children.map(item);
    for (const child of replies) parents.get(child.parent_id!)!.replies!.push(child);
    level.forEach((node, i) => {
      const list = node.replies!;
      if (source[i].children > list.length) {
        node.replyCursor = list.length ? next(list[list.length - 1], list[0].id === pin ? pin : 0) : '';
      }
    });
    left -= children.length;
    level = replies;
    source = children;
  }
  return { items, nextCursor, total: count?.n };
}
