import type { NextRequest } from 'next/server';
import { one, query, execute } from '@/lib/db';
import { currentUser, fail, ok, ApiError, clientIp, hasPerm } from '@/lib/http';
import { contentFromRow, contentSelect, hydrateTags, canViewContent } from '@/lib/content';
import { deleteContent, editContent } from '@/lib/content-service';
import { seenToday } from '@/lib/rate';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const viewer = await currentUser(request);
    const preview = request.nextUrl.searchParams.get('preview') === '1' && await hasPerm(viewer, ['content:view', 'content:review']);
    const kind = request.nextUrl.searchParams.get('type');
    const numericId = /^[0-9]+$/.test(id);
    const matches = await query<any>(contentSelect + ' WHERE c.deleted_at IS NULL AND ' + (numericId ? 'c.id=?' : 'c.slug=?') + (kind ? ' AND c.type=?' : '') + ' LIMIT 2', kind ? [id,kind] : [id]);
    const row = matches.length === 1 ? matches[0] : null;
    if (!row || row.deleted_at) throw new ApiError(404, '内容不存在', 'not_found');
    const privileged = viewer && (viewer.id === row.user_id || preview);
    if (row.status !== 'published' && !privileged) throw new ApiError(404, '内容不存在', 'not_found');
    // 可见性：私密/仅关注者内容对无关访客按不存在处理
    if (!preview && !(await canViewContent(row, viewer))) throw new ApiError(404, '内容不存在', 'not_found');
    // 草稿仅供续写和预览。增加浏览量也会触发 updated_at 自动更新，打乱草稿顺序。
    const recordView = row.status !== 'draft';
    const bumped = recordView && !(await seenToday(`view:${viewer?.id || clientIp(request)}:${row.id}`));
    if (bumped) await execute('UPDATE contents SET view_count=view_count+1 WHERE id=?', [row.id]);
    if (recordView && viewer) await execute('INSERT INTO view_history (user_id,content_id,viewed_at) VALUES (?,?,NOW()) ON DUPLICATE KEY UPDATE viewed_at=NOW()', [viewer.id, row.id]);
    const item = contentFromRow({ ...row, view_count: (row.view_count || 0) + (bumped ? 1 : 0) });
    await hydrateTags([item]);
    if (item.author) {
      item.author.stats = await one<any>(
        `SELECT (SELECT COUNT(*) FROM contents WHERE user_id=? AND status='published' AND deleted_at IS NULL AND (visibility='public' OR visibility='' OR visibility IS NULL)) posts,
          (SELECT COUNT(*) FROM follows WHERE target_type='user' AND target_id=?) followers,
          (SELECT COUNT(*) FROM follows WHERE follower_id=? AND target_type='user') following`,
        [item.author.id, item.author.id, item.author.id],
      );
      item.author.certified = Boolean(await one("SELECT 1 FROM cert_applications WHERE user_id=? AND status='approved' LIMIT 1", [item.author.id]));
    }
    if (viewer) {
      item.liked = Boolean(await one('SELECT 1 FROM likes WHERE user_id=? AND target_type=? AND target_id=?', [viewer.id, 'content', item.id]));
      item.favorited = Boolean(await one('SELECT 1 FROM favorites WHERE user_id=? AND content_id=?', [viewer.id, item.id]));
      if (item.author) item.author.followed = Boolean(await one("SELECT 1 FROM follows WHERE follower_id=? AND target_type='user' AND target_id=?", [viewer.id, item.author.id]));
    }
    const related = await query<any>(`${contentSelect} WHERE c.type=? AND c.id<>? AND c.status='published' AND c.deleted_at IS NULL AND (c.visibility IS NULL OR c.visibility='' OR c.visibility='public') ORDER BY c.view_count DESC LIMIT 4`, [row.type, row.id]);
    // 上一篇 / 下一篇：仅文章详情使用，按发布时间取相邻文章（上一篇=更早，下一篇=更新）。
    // 只取公开可见的已发布文章，私密/仅关注者内容不参与，避免向无关访客泄露其存在。
    let prev: { id: number; title: string | null; slug: string } | null = null;
    let next: { id: number; title: string | null; slug: string } | null = null;
    if (row.type === 'article') {
      const pubAt = row.published_at || row.created_at;
      const adjacentBase = `SELECT c.id,c.title,c.slug FROM contents c
        WHERE c.type='article' AND c.status='published' AND c.deleted_at IS NULL AND c.id<>?
          AND (c.visibility IS NULL OR c.visibility='' OR c.visibility='public')`;
      prev = await one<any>(`${adjacentBase} AND (COALESCE(c.published_at,c.created_at) < ? OR (COALESCE(c.published_at,c.created_at) = ? AND c.id < ?))
        ORDER BY COALESCE(c.published_at,c.created_at) DESC, c.id DESC LIMIT 1`, [row.id, pubAt, pubAt, row.id]) || null;
      next = await one<any>(`${adjacentBase} AND (COALESCE(c.published_at,c.created_at) > ? OR (COALESCE(c.published_at,c.created_at) = ? AND c.id > ?))
        ORDER BY COALESCE(c.published_at,c.created_at) ASC, c.id ASC LIMIT 1`, [row.id, pubAt, pubAt, row.id]) || null;
    }
    const vote = await one<any>('SELECT * FROM votes WHERE content_id=? LIMIT 1', [row.id]);
    let voteData = null;
    if (vote) {
      const options = await query<any>('SELECT * FROM vote_options WHERE vote_id=? ORDER BY id', [vote.id]);
      const mine = viewer ? await query<any>('SELECT option_id FROM vote_records WHERE vote_id=? AND user_id=?', [vote.id, viewer.id]) : [];
      voteData = { ...vote, options, voted: mine.map((x) => x.option_id), total: options.reduce((n, o) => n + o.vote_count, 0) };
    }
    return ok({ content: item, related: await hydrateTags(related.map(contentFromRow)), vote: voteData, prev, next });
  } catch (error) { return fail(error); }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const viewer = await currentUser(request);
    const preview = request.nextUrl.searchParams.get('preview') === '1' && await hasPerm(viewer, ['content:view', 'content:review']);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    if (!/^[1-9][0-9]*$/.test(id)) throw new ApiError(400,'编辑需要稿件编号');
    return ok(await editContent(request, viewer, Number(id), await request.json()), '保存成功');
  } catch (error) { return fail(error); }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const viewer = await currentUser(request);
    const preview = request.nextUrl.searchParams.get('preview') === '1' && await hasPerm(viewer, ['content:view', 'content:review']);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const result = await deleteContent(request, viewer, id, 'web');
    return ok({ id: result.id }, '已删除');
  } catch (error) { return fail(error); }
}