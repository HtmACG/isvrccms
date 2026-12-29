import type { Banner, Category, Comment, Content, Tag, User } from './types';
import { cleanHtml } from './sanitize';

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function contentHtml(value: unknown) {
  const raw = String(value || '');
  if (!raw) return '';
  // 读层兜底净化：历史数据/旁路写入的恶意 HTML 也在输出前剥离（纵深防御）
  if (/<[a-z][\s\S]*>/i.test(raw)) return cleanHtml(raw);
  return escapeHtml(raw).replace(/\r?\n/g, '<br/>');
}

export function parseJson<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'object') return value as T;
  try { return JSON.parse(String(value)) as T; } catch { return fallback; }
}

/** 用户公开资料。
 *  - email/phone 属敏感 PII：仅本人（self=true）或后台管理场景可输出，默认 fail-closed；
 *  - A-07：role / admin_role_id / status / gender / hide_* / limit_stranger_dm / notify_* 属内部字段，
 *    非本人一律不下发（连键名都不出现），避免 /api/users、/api/contents、/api/search 等公开接口被批量枚举；
 *    self=true 时完整返回（本人设置页、后台管理）。 */
export function publicUser(row: any, self = false): User | null {
  if (!row) return null;
  const base: Record<string, unknown> = {
    id: row.id, fur_id: row.fur_id, username: row.username, nickname: row.nickname,
    avatar: row.avatar || null, cover: row.cover || null, bio: row.bio || null,
    created_at: row.created_at, reg_location: row.reg_location || null,
    birthday: row.birthday || null, user_tags: row.user_tags || null,
    followed: Boolean(row.followed), certified: Boolean(row.certified), realnameVerified: Boolean(row.realname_verified),
    stats: row.stats || undefined,
  };
  if (!self) return base as unknown as User;
  return {
    ...base,
    role: row.role, admin_role_id: row.admin_role_id || null, status: row.status ?? 1, gender: row.gender ?? 0,
    email: row.email || null, phone: row.phone || null,
    avatar_source: row.avatar_source || null, qq_avatar: row.qq_avatar || null,
    hide_likes: row.hide_likes, hide_following: row.hide_following, hide_followers: row.hide_followers,
    hide_status: row.hide_status, hide_favorites: row.hide_favorites, limit_stranger_dm: row.limit_stranger_dm,
    notify_message: row.notify_message, notify_like: row.notify_like, notify_comment: row.notify_comment,
    notify_system: row.notify_system, notify_dnd: row.notify_dnd,
  } as unknown as User;
}

export function mapCategory(row: any): Category {
  return {
    id: row.id, kind: row.kind, name: row.name, slug: row.slug,
    description: row.description || null, icon: row.icon || null, sort: row.sort,
    status: row.status, follow_count: row.follow_count || 0,
    content_count: row.content_count ?? 0, followed: Boolean(row.followed),
  };
}

export function mapTag(row: any): Tag {
  return { id: row.id, name: row.name, slug: row.slug, post_count: row.post_count || 0, follow_count: row.follow_count || 0, view_count: row.view_count || 0, is_hot: row.is_hot || 0 };
}

export function mapContent(row: any): Content {
  return {
    id: row.id, type: row.type, format: row.format, user_id: row.user_id, category_id: row.category_id ?? null, board_id: row.board_id ?? null,
    title: row.title || null, slug: row.slug, summary: row.summary || null, content: contentHtml(row.content),
    cover: row.cover || null, images: parseJson<string[]>(row.images, []), video_url: row.video_url || null,
    revision: row.revision, scheduled_at: row.scheduled_at ? new Date(row.scheduled_at).toISOString() : null,
    status: row.status, is_pinned: row.is_pinned || 0, is_official: row.is_official || 0, is_featured: row.is_featured || 0,
    allow_comment: row.allow_comment ?? 1, visibility: row.visibility || 'public', location: row.location || null,
    ip_location: row.ip_location || null,
    declaration: row.declaration || null, view_count: row.view_count || 0, like_count: row.like_count || 0,
    comment_count: row.comment_count || 0, favorite_count: row.favorite_count || 0, share_count: row.share_count || 0,
    extra: parseJson<Record<string, unknown> | null>(row.extra, null), published_at: row.published_at || null,
    created_at: row.created_at, updated_at: row.updated_at, deleted_at: row.deleted_at || null,
    author: publicUser(row.author) || undefined, category: row.category ? mapCategory(row.category) : null,
    tags: Array.isArray(row.tags) ? row.tags.map(mapTag) : [], liked: Boolean(row.liked), favorited: Boolean(row.favorited),
  };
}

export function mapComment(row: any): Comment {
  return {
    id: row.id, content_id: row.content_id, user_id: row.user_id, parent_id: row.parent_id ?? null,
    reply_to_id: row.reply_to_id ?? null, content: row.content, like_count: row.like_count || 0,
    is_author: row.is_author || 0, created_at: row.created_at, user: publicUser(row.user) || undefined,
    ip_location: row.ip_location || null,
    liked: Boolean(row.liked), replies: [], reply_to: row.reply_to || null,
  };
}

export function mapBanner(row: any): Banner {
  return { id: row.id, title: row.title, category: row.category, author: row.author, avatar: row.avatar, date: row.date, image: row.image, link: row.link, position: row.position, style: row.style, sort: row.sort, status: row.status, page: row.page || 'home' };
}