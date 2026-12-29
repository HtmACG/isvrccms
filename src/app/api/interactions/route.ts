import type { NextRequest } from 'next/server';
import { execute, one } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';
import { notify } from '@/lib/audit';
import { canViewContent } from '@/lib/content';

export async function POST(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const body = await request.json();
    const action = String(body.action || '');
    const targetId = Number(body.targetId || 0);
    if (!targetId) throw new ApiError(400, '参数错误', 'bad_request');
    if (action === 'like') {
      const content = await one<any>('SELECT id,user_id,type,status,visibility,like_count FROM contents WHERE id=? AND deleted_at IS NULL', [targetId]);
      if (!content) throw new ApiError(404, '内容不存在', 'not_found');
      // 未发布内容仅作者本人可交互；私密/仅关注者内容需通过可见性校验，避免越权探测与刷计数
      if (content.status !== 'published' && content.user_id !== viewer.id) throw new ApiError(404, '内容不存在', 'not_found');
      if (!(await canViewContent(content, viewer))) throw new ApiError(404, '内容不存在', 'not_found');
      const exists = await one('SELECT id FROM likes WHERE user_id=? AND target_type=? AND target_id=?', [viewer.id, 'content', targetId]);
      if (exists) {
        // 并发取消时只有真正删掉记录的那次扣计数，避免 like_count 被刷低
        const del = await execute('DELETE FROM likes WHERE id=?', [exists.id]);
        if (del.affectedRows) await execute('UPDATE contents SET like_count=GREATEST(0,like_count-1) WHERE id=?', [targetId]);
      } else {
        await execute("INSERT INTO likes (user_id,target_type,target_id) VALUES (?, 'content', ?)", [viewer.id, targetId]);
        await execute('UPDATE contents SET like_count=like_count+1 WHERE id=?', [targetId]);
        await notify({ userId: content.user_id, actorId: viewer.id, category: 'like', title: '收到新喜欢', content: `${viewer.nickname} 喜欢了你的内容`, link: `/${content.type === 'article' ? 'article' : content.type === 'work' ? 'work' : 'detail'}/${content.id}`, targetType: 'content', targetId });
      }
      const row = await one<{ like_count: number }>('SELECT like_count FROM contents WHERE id=?', [targetId]);
      return ok({ liked: !exists, count: row?.like_count || 0 });
    }
    if (action === 'favorite') {
      const content = await one<any>('SELECT id,user_id,type,status,visibility FROM contents WHERE id=? AND deleted_at IS NULL', [targetId]);
      if (!content) throw new ApiError(404, '内容不存在', 'not_found');
      if (content.status !== 'published' && content.user_id !== viewer.id) throw new ApiError(404, '内容不存在', 'not_found');
      if (!(await canViewContent(content, viewer))) throw new ApiError(404, '内容不存在', 'not_found');
      const exists = await one('SELECT id FROM favorites WHERE user_id=? AND content_id=?', [viewer.id, targetId]);
      if (exists) {
        const del = await execute('DELETE FROM favorites WHERE id=?', [exists.id]);
        if (del.affectedRows) await execute('UPDATE contents SET favorite_count=GREATEST(0,favorite_count-1) WHERE id=?', [targetId]);
      } else {
        await execute('INSERT INTO favorites (user_id,content_id,folder_id) VALUES (?,?,?)', [viewer.id, targetId, body.folderId || null]);
        await execute('UPDATE contents SET favorite_count=favorite_count+1 WHERE id=?', [targetId]);
        await notify({ userId: content.user_id, actorId: viewer.id, category: 'favorite', title: '收到新收藏', content: `${viewer.nickname} 收藏了你的内容`, link: `/${content.type === 'article' ? 'article' : content.type === 'work' ? 'work' : 'detail'}/${content.id}`, targetType: 'content', targetId });
      }
      const row = await one<{ favorite_count: number }>('SELECT favorite_count FROM contents WHERE id=?', [targetId]);
      return ok({ favorited: !exists, count: row?.favorite_count || 0 });
    }
    if (action === 'follow') {
      const targetType = body.targetType === 'tag' ? 'tag' : body.targetType === 'category' ? 'category' : body.targetType === 'board' ? 'board' : 'user';
      if (targetType === 'user' && targetId === viewer.id) throw new ApiError(400, '不能关注自己', 'bad_request');
      const table = targetType === 'user' ? 'users' : targetType === 'tag' ? 'tags' : targetType === 'board' ? 'forum_boards' : 'categories';
      const target = await one(`SELECT id FROM ${table} WHERE id=?${targetType === 'board' ? ' AND status=1' : ''}`, [targetId]);
      if (!target) throw new ApiError(404, '关注对象不存在', 'not_found');
      const exists = await one('SELECT id FROM follows WHERE follower_id=? AND target_type=? AND target_id=?', [viewer.id, targetType, targetId]);
      if (exists) await execute('DELETE FROM follows WHERE id=?', [exists.id]);
      else {
        await execute('INSERT INTO follows (follower_id,target_type,target_id) VALUES (?,?,?)', [viewer.id, targetType, targetId]);
        if (targetType === 'user') await notify({ userId: targetId, actorId: viewer.id, category: 'follow', title: '新粉丝', content: `${viewer.nickname} 关注了你`, link: `/furid/${viewer.fur_id}`, targetType: 'user', targetId: viewer.id });
      }
      const row = await one<{ c: number }>('SELECT COUNT(*) c FROM follows WHERE target_type=? AND target_id=?', [targetType, targetId]);
      return ok({ followed: !exists, count: row?.c || 0 });
    }
    throw new ApiError(400, '未知操作', 'bad_request');
  } catch (error) { return fail(error); }
}