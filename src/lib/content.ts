import { one, query } from './db';
import type { SessionUser } from './auth';
import { mapCategory, mapContent, parseJson, publicUser } from './serialize';
import type { Content } from './types';

// 列表保留卡片字段，正文仅在详情、编辑、审核和开放接口读取。
const cardFields = `c.id,c.type,c.format,c.user_id,c.category_id,c.board_id,c.title,c.slug,c.summary,
    c.cover,c.images,c.video_url,c.revision,c.scheduled_at,c.status,c.is_pinned,c.is_official,c.is_featured,
    c.allow_comment,c.visibility,c.location,c.ip_location,c.declaration,c.view_count,c.like_count,
    c.comment_count,c.favorite_count,c.share_count,c.extra,c.published_at,c.created_at,c.updated_at,c.deleted_at`;

const joinedFields = `,
    u.id AS a_id, u.username AS a_username, u.nickname AS a_nickname, u.avatar AS a_avatar,
    u.fur_id AS a_fur_id, u.role AS a_role, u.bio AS a_bio,
    EXISTS (SELECT 1 FROM cert_applications ca WHERE ca.user_id=u.id AND ca.status='approved') AS a_certified,
    cat.id AS cat_id, cat.kind AS cat_kind, cat.name AS cat_name, cat.slug AS cat_slug,
    cat.description AS cat_description, cat.icon AS cat_icon, cat.sort AS cat_sort,
    mv.width AS video_width, mv.height AS video_height, mv.size AS video_size, mv.duration AS video_duration,
    mi.width AS cover_width, mi.height AS cover_height
  FROM contents c
  JOIN users u ON u.id = c.user_id
  LEFT JOIN categories cat ON cat.id = c.category_id
  LEFT JOIN media_files mv ON mv.url = c.video_url
  LEFT JOIN media_files mi ON mi.url = c.cover
`;

export const contentSelect = 'SELECT c.*' + joinedFields;
export const cardSelect = 'SELECT ' + cardFields + joinedFields;
export const profileCardSelect = (time: string, key: string) =>
  `SELECT ${time} sort_time, ${key} sort_id,
    EXISTS(SELECT 1 FROM likes mine WHERE mine.user_id=? AND mine.target_type='content' AND mine.target_id=c.id) liked,
    EXISTS(SELECT 1 FROM favorites mine WHERE mine.user_id=? AND mine.content_id=c.id) favorited,` + cardFields + joinedFields;
export const creatorCardSelect = 'SELECT c.review_reason,' + cardFields + joinedFields;

export function contentFromRow(row: any): Content {
  const content = mapContent(row);
  if (row.a_id) {
    content.author = publicUser({
      id: row.a_id, username: row.a_username, nickname: row.a_nickname, avatar: row.a_avatar,
      fur_id: row.a_fur_id, role: row.a_role, bio: row.a_bio, certified: row.a_certified,
    }) || undefined;
  }
  if (row.cat_id) content.category = mapCategory({ id: row.cat_id, kind: row.cat_kind, name: row.cat_name, slug: row.cat_slug, description: row.cat_description, icon: row.cat_icon, sort: row.cat_sort, status: 1 });
  content.images = parseJson<string[]>(row.images, []);
  content.image_count = content.images.length + (row.cover && !content.images.includes(row.cover) ? 1 : 0);
  content.video_meta = row.video_url
    ? { width: row.video_width ?? null, height: row.video_height ?? null, size: row.video_size ?? null, duration: row.video_duration ?? null }
    : null;
  content.cover_meta = { width: row.cover_width ?? null, height: row.cover_height ?? null };
  return content;
}

export async function hydrateTags(contents: Content[]) {
  if (!contents.length) return contents;
  const ids = [...new Set(contents.map((c) => c.id))];
  const placeholders = ids.map(() => '?').join(',');
  const rows = await query<any>(
    `SELECT ct.content_id, t.* FROM content_tags ct JOIN tags t ON t.id = ct.tag_id WHERE ct.content_id IN (${placeholders})`,
    ids,
  );
  const byContent = new Map<number, any[]>();
  for (const row of rows) {
    const list = byContent.get(row.content_id) || [];
    list.push({ id: row.id, name: row.name, slug: row.slug, post_count: row.post_count, follow_count: row.follow_count, view_count: row.view_count, is_hot: row.is_hot });
    byContent.set(row.content_id, list);
  }
  for (const content of contents) content.tags = byContent.get(content.id) || [];
  return contents;
}

export function contentWhere(type?: string, status = 'published') {
  const where: string[] = ['c.deleted_at IS NULL'];
  const params: any[] = [];
  if (status) { where.push('c.status = ?'); params.push(status); }
  if (type && type !== 'all') { where.push('c.type = ?'); params.push(type); }
  return { where, params };
}

/** 可见性过滤 SQL 片段：public（含历史空值）全员可见；followers 仅关注作者的人可见；private 仅作者本人可见。
 *  staff=true（持有 content 权限的后台角色） bypass，供审核场景使用 */
export function visibilityWhere(viewerId: number | null, staff = false, alias = 'c'): { sql: string; params: unknown[] } {
  if (staff) return { sql: '1=1', params: [] };
  const pub = `(${alias}.visibility IS NULL OR ${alias}.visibility='' OR ${alias}.visibility='public')`;
  if (!viewerId) return { sql: pub, params: [] };
  return {
    sql: `(${pub} OR ${alias}.user_id=? OR (${alias}.visibility='followers' AND EXISTS (SELECT 1 FROM follows fv WHERE fv.follower_id=? AND fv.target_type='user' AND fv.target_id=${alias}.user_id)))`,
    params: [viewerId, viewerId],
  };
}

/** 单条内容可见性判断（详情 / 评论等单行场景），口径与 visibilityWhere 一致 */
export async function canViewContent(row: { user_id: number; visibility?: string | null }, viewer: SessionUser | null): Promise<boolean> {
  const v = row.visibility || 'public';
  if (v === 'public') return true;
  if (!viewer) return false;
  if (viewer.id === row.user_id) return true;
  if (v === 'followers') {
    return Boolean(await one('SELECT 1 FROM follows WHERE follower_id=? AND target_type=? AND target_id=?', [viewer.id, 'user', row.user_id]));
  }
  return false;
}