import type { ResultSetHeader } from 'mysql2';
import type { NextRequest } from 'next/server';
import { query, one, withTransaction } from '@/lib/db';
import { currentUser, fail, ok, ApiError, clientIp, hasPerm } from '@/lib/http';
import { mapComment } from '@/lib/serialize';
import { canViewContent } from '@/lib/content';
import { notify } from '@/lib/audit';
import { moderate } from '@/lib/sensitive';
import { resolveRequestLocation } from '@/lib/ip-location';
import { getSettings, truthy, numeric } from '@/lib/settings';
import { rateLimit } from '@/lib/rate';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const viewer = await currentUser(request);
    const preview = request.nextUrl.searchParams.get('preview') === '1' && await hasPerm(viewer, ['content:view', 'content:review']);
    const content = await one<any>('SELECT id,user_id,status,allow_comment,visibility FROM contents WHERE id=? AND deleted_at IS NULL', [id]);
    if (!content) throw new ApiError(404, '内容不存在', 'not_found');
    // 草稿 / 待审 / 已下线内容仅作者本人或有内容查看/审核权限的后台角色可见
    const canSeeUnpublished = viewer && (viewer.id === content.user_id || preview);
    if (content.status !== 'published' && !canSeeUnpublished) throw new ApiError(404, '内容不存在', 'not_found');
    // 私密/仅关注者内容的评论区同样不对外暴露
    if (!preview && !(await canViewContent(content, viewer))) throw new ApiError(404, '内容不存在', 'not_found');
    const sort = request.nextUrl.searchParams.get('sort');
    const order = sort === 'hot' ? 'c.like_count DESC, c.created_at ASC' : sort === 'new' ? 'c.created_at DESC' : 'c.created_at ASC';
    const rows = await query<any>(
      `SELECT c.*, u.id user_id, u.username, u.nickname, u.avatar, u.role, ru.nickname reply_to,
        (SELECT COUNT(*) FROM cert_applications ca WHERE ca.user_id=u.id AND ca.status='approved')>0 certified,
        EXISTS (SELECT 1 FROM comment_likes cl WHERE cl.comment_id=c.id AND cl.user_id=?) liked
       FROM comments c JOIN users u ON u.id=c.user_id LEFT JOIN users ru ON ru.id=c.reply_to_id
       WHERE c.content_id=? AND c.status='visible' ORDER BY ${order}`,
      [viewer?.id || 0, content.id],
    );
    const items = rows.map((r) => mapComment({ ...r, user: r }));
    const map = new Map(items.map((x) => [x.id, x]));
    const roots: any[] = [];
    for (const item of items) {
      if (item.parent_id && map.has(item.parent_id)) map.get(item.parent_id)!.replies!.push(item);
      else roots.push(item);
    }
    return ok({ items: roots, total: items.length, allowComment: Boolean(content.allow_comment) });
  } catch (error) { return fail(error); }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const content = await one<any>('SELECT id,user_id,status,allow_comment,title,type,visibility FROM contents WHERE id=? AND deleted_at IS NULL', [id]);
    if (!content) throw new ApiError(404, '内容不存在', 'not_found');
    if (content.status !== 'published') throw new ApiError(404, '内容不存在', 'not_found');
    if (!(await canViewContent(content, viewer))) throw new ApiError(404, '内容不存在', 'not_found');
    if (!content.allow_comment) throw new ApiError(403, '该内容已关闭评论', 'forbidden');
    const settings = await getSettings();
    if (!truthy(settings.comment_enable, true)) throw new ApiError(403, '评论功能已关闭', 'forbidden');
    if (truthy(settings.rate_limit_enable, false) && !(await rateLimit(`comment:${viewer.id}`, Math.max(1, numeric(settings.rate_limit_comment, 30)), 3600_000))) {
      throw new ApiError(429, '评论过于频繁，请稍后再试', 'too_many_requests');
    }
    if (truthy(settings.realname_force, false) && (viewer.adminPending || !['super', 'admin'].includes(viewer.role))) {
      const verified = await one("SELECT 1 FROM realname_applications WHERE user_id=? AND status='approved' LIMIT 1", [viewer.id]);
      if (!verified) throw new ApiError(403, '平台已开启强制实名，请先完成实名认证后再评论', 'realname_required');
    }
    const body = await request.json();
    const rawText = String(body.content || '').trim();
    if (!rawText) throw new ApiError(400, '请输入评论内容', 'bad_request');
    if (rawText.length > 2000) throw new ApiError(400, '评论过长', 'bad_request');
    const text = (await moderate(rawText)).text;
    let parentId = body.parentId ? Number(body.parentId) : null;
    let replyToId = null;
    if (parentId) {
      const parent = await one<any>('SELECT id,user_id,parent_id FROM comments WHERE status=\'visible\' AND id=? AND content_id=?', [parentId, content.id]);
      if (!parent) throw new ApiError(400, '回复目标不存在', 'bad_request');
      replyToId = parent.user_id;
      // 评论最大层级：沿父链上溯计算深度，超出上限时平铺到顶层评论（1 级则不允许嵌套）
      const maxDepth = Math.min(5, Math.max(1, numeric(settings.comment_max_depth, 3)));
      let parentDepth = 1;
      let rootId = parent.id;
      let cursor: any = parent;
      while (cursor.parent_id && parentDepth < 10) {
        const up = await one<any>('SELECT id,parent_id FROM comments WHERE status=\'visible\' AND id=? AND content_id=?', [cursor.parent_id, content.id]);
        if (!up) break;
        cursor = up;
        rootId = up.id;
        parentDepth++;
      }
      if (parentDepth + 1 > maxDepth) parentId = maxDepth <= 1 ? null : rootId;
    }
    const ip = clientIp(request);
    const ipLocation = await resolveRequestLocation(request, ip);
    const result = await withTransaction(async conn => {
      const [target] = await conn.query<any[]>("SELECT id FROM contents WHERE id=? AND visibility<=>? AND status='published' AND deleted_at IS NULL AND allow_comment=1 FOR UPDATE",[content.id,content.visibility]);
      if (!target.length) throw new ApiError(409,'稿件已变化');
      const [created] = await conn.execute<ResultSetHeader>(
      'INSERT INTO comments (content_id,user_id,parent_id,reply_to_id,content,status,is_author,ip,ip_location) VALUES (?,?,?,?,?,?,?,?,?)',
      [content.id, viewer.id, parentId, replyToId, text, 'visible', content.user_id === viewer.id ? 1 : 0, ip, ipLocation],
    );
      await conn.execute('UPDATE contents SET comment_count=comment_count+1 WHERE id=?', [content.id]);
      return created;
    });
    await notify({ userId: content.user_id, actorId: viewer.id, category: 'comment', title: '收到新评论', content: `${viewer.nickname} 评论了你的内容`, link: `/${content.type === 'article' ? 'article' : content.type === 'work' ? 'work' : 'detail'}/${content.id}`, targetType: 'content', targetId: content.id });
    if (replyToId && replyToId !== content.user_id) await notify({ userId: replyToId, actorId: viewer.id, category: 'reply', title: '收到新回复', content: `${viewer.nickname} 回复了你`, link: `/${content.type === 'article' ? 'article' : content.type === 'work' ? 'work' : 'detail'}/${content.id}`, targetType: 'content', targetId: content.id });
    // @成员通知：解析前端插入的 [at:fur_id:昵称] 令牌，逐个通知被@者（不含自己，最多 10 人）
    const mentionFurs = new Set<number>();
    const atRe = /\[at:(\d+):[^[\]\n]{1,50}\]/g;
    let atMatch: RegExpExecArray | null;
    while ((atMatch = atRe.exec(text))) mentionFurs.add(Number(atMatch[1]));
    if (mentionFurs.size) {
      const furs = [...mentionFurs].slice(0, 10);
      const mentioned = await query<{ id: number }>(`SELECT id FROM users WHERE fur_id IN (${furs.map(() => '?').join(',')}) AND id<>? AND status=1`, [...furs, viewer.id]);
      const link = `/${content.type === 'article' ? 'article' : content.type === 'work' ? 'work' : 'detail'}/${content.id}`;
      for (const u of mentioned) await notify({ userId: u.id, actorId: viewer.id, category: 'mention', title: '有人在评论中@你', content: `${viewer.nickname} 在评论中提到了你`, link, targetType: 'content', targetId: content.id });
    }
    const row = await one<any>("SELECT c.*, u.id user_id, u.username, u.nickname, u.avatar, u.role, (SELECT COUNT(*) FROM cert_applications ca WHERE ca.user_id=u.id AND ca.status='approved')>0 certified FROM comments c JOIN users u ON u.id=c.user_id WHERE c.id=?", [result.insertId]);
    return ok(mapComment({ ...row, user: row }), '评论成功', 201);
  } catch (error) { return fail(error); }
}