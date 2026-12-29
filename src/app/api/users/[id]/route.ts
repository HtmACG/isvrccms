import type { NextRequest } from 'next/server';
import { one, query } from '@/lib/db';
import { currentUser, ok, fail, ApiError, hasPerm } from '@/lib/http';
import { publicUser } from '@/lib/serialize';
import { contentFromRow, contentSelect, hydrateTags, visibilityWhere } from '@/lib/content';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const viewer = await currentUser(request);
    const user = await one<any>(`SELECT * FROM users WHERE ${/^\d+$/.test(id) ? '(id=? OR fur_id=?)' : '(username=? OR fur_id=?)'} LIMIT 1`, /^\d+$/.test(id) ? [id, id] : [id, id]);
    if (!user) throw new ApiError(404, '用户不存在', 'not_found');
    const isSelf = viewer?.id === user.id;
    // 可见性：私密/仅关注者内容不出现在他人主页；持有 content 权限的后台角色可 bypass（审核）
    const staff = await hasPerm(viewer, ['content:view', 'content:review']);
    const vis = visibilityWhere(viewer?.id ?? null, staff);
    const showPosts = isSelf || !user.hide_status;
    const stats = await one<any>(
      `SELECT
        (SELECT COUNT(*) FROM contents c WHERE c.user_id=? AND c.status='published' AND c.deleted_at IS NULL AND ${vis.sql}) posts,
        (SELECT COUNT(*) FROM comments WHERE user_id=? AND status='visible') replies,
        (SELECT COALESCE(SUM(like_count),0) FROM contents c WHERE c.user_id=? AND c.status='published' AND c.deleted_at IS NULL AND ${vis.sql}) likes,
        (SELECT COUNT(*) FROM follows WHERE target_type='user' AND target_id=?) followers,
        (SELECT COUNT(*) FROM follows WHERE follower_id=? AND target_type='user') following,
        (SELECT COUNT(*) FROM favorites WHERE user_id=?) favorites,
        (SELECT COUNT(*) FROM cert_applications WHERE user_id=? AND status='approved') certified`,
      [user.id, ...vis.params, user.id, user.id, ...vis.params, user.id, user.id, user.id, user.id],
    );
    if (!showPosts && stats) stats.posts = stats.likes = 0;
    const followed = viewer ? Boolean(await one("SELECT 1 FROM follows WHERE follower_id=? AND target_type='user' AND target_id=?", [viewer.id, user.id])) : false;
    const contents = !showPosts ? [] : await hydrateTags((await query<any>(`${contentSelect} WHERE c.user_id=? AND c.status='published' AND c.deleted_at IS NULL AND ${vis.sql} ORDER BY c.published_at DESC LIMIT 20`, [user.id, ...vis.params])).map(contentFromRow));
    const works = !showPosts ? [] : await hydrateTags((await query<any>(`${contentSelect} WHERE c.user_id=? AND c.type='work' AND c.status='published' AND c.deleted_at IS NULL AND ${vis.sql} ORDER BY c.published_at DESC LIMIT 20`, [user.id, ...vis.params])).map(contentFromRow));
    const articles = !showPosts ? [] : await hydrateTags((await query<any>(`${contentSelect} WHERE c.user_id=? AND c.type='article' AND c.status='published' AND c.deleted_at IS NULL AND ${vis.sql} ORDER BY c.published_at DESC LIMIT 20`, [user.id, ...vis.params])).map(contentFromRow));
    const visCo = visibilityWhere(viewer?.id ?? null, staff, 'co');
    const replies = await query<any>(
      `SELECT c.id,c.content,c.created_at,c.content_id,co.title content_title,co.type content_type
       FROM comments c JOIN contents co ON co.id=c.content_id
       WHERE c.user_id=? AND c.status='visible' AND co.status='published' AND co.deleted_at IS NULL AND ${visCo.sql} ORDER BY c.created_at DESC LIMIT 30`,
      [user.id, ...visCo.params],
    );
    // 隐藏开关只在服务端读取（publicUser 非 self 不再下发 hide_*）：隐藏时返回 null，前端据此隐藏页签
    // 点赞/收藏只返回已发布且当前访客可见的内容，避免草稿/私密内容通过公开主页泄露
    const liked = isSelf || !user.hide_likes
      ? await hydrateTags((await query<any>(`${contentSelect} JOIN likes l ON l.target_type='content' AND l.target_id=c.id AND l.user_id=? WHERE c.status='published' AND c.deleted_at IS NULL AND ${vis.sql} ORDER BY l.created_at DESC LIMIT 20`, [user.id, ...vis.params])).map(contentFromRow))
      : null;
    const favorites = isSelf || !user.hide_favorites
      ? await hydrateTags((await query<any>(`${contentSelect} JOIN favorites f ON f.content_id=c.id AND f.user_id=? WHERE c.status='published' AND c.deleted_at IS NULL AND ${vis.sql} ORDER BY f.created_at DESC LIMIT 20`, [user.id, ...vis.params])).map(contentFromRow))
      : null;
    return ok({ user: publicUser({ ...user, stats, certified: stats.certified > 0, followed }, isSelf), isSelf, contents, works, articles, replies, liked, favorites });
  } catch (error) { return fail(error); }
}