import { cacheBump } from '@/lib/cache';
import { contentHref } from '@/lib/content-path';
import { changeReaction } from '@/lib/interactions';
import type { NextRequest } from 'next/server';
import { withTransaction, one } from '@/lib/db';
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
    if (action === 'like' || action === 'favorite') {
      const row = await one<any>("SELECT id,type,slug,user_id,visibility FROM contents WHERE id=? AND status='published' AND deleted_at IS NULL",[targetId]);
      if (!row || !(await canViewContent(row,viewer))) throw new ApiError(404,'内容不存在');
      const {active,count,changed} = await changeReaction(action,viewer.id,targetId,body.active,body.folderId);
      if (changed) await cacheBump('home');
      if (changed && active) await notify({
        userId:row.user_id,actorId:viewer.id,category:action,title:action === 'like' ? '收到新喜欢' : '收到新收藏',
        content:viewer.nickname + (action === 'like' ? ' 喜欢了你的内容' : ' 收藏了你的内容'),link:contentHref(row),targetType:'content',targetId
      }).catch(()=>{});
      return ok(action === 'like' ? {liked:active,count} : {favorited:active,count});
    }
    if (action === 'follow') {
      const targetType = body.targetType === 'tag' ? 'tag' : body.targetType === 'category' ? 'category' : body.targetType === 'board' ? 'board' : 'user';
      if (targetType === 'user' && targetId === viewer.id) throw new ApiError(400, '不能关注自己', 'bad_request');
      const table = targetType === 'user' ? 'users' : targetType === 'tag' ? 'tags' : targetType === 'board' ? 'forum_boards' : 'categories';
      const target = await one(`SELECT id FROM ${table} WHERE id=?${targetType === 'board' ? ' AND status=1' : ''}`, [targetId]);
      if (!target) throw new ApiError(404, '关注对象不存在', 'not_found');
      if (body.active !== undefined && typeof body.active !== 'boolean') throw new ApiError(400, '无效操作');
      const params = [viewer.id, targetType, targetId];
      const { followed, changed } = await withTransaction(async conn => {
        // 先锁当前用户，串行处理同一账号的关注请求。保留旧客户端的切换语义。
        await conn.execute('SELECT id FROM users WHERE id=? FOR UPDATE', [viewer.id]);
        const [rows] = await conn.query<any[]>('SELECT id FROM follows WHERE follower_id=? AND target_type=? AND target_id=?', params);
        const followed = typeof body.active === 'boolean' ? body.active : !rows.length;
        if (followed === Boolean(rows.length)) return { followed, changed: false };
        if (followed) await conn.execute('INSERT INTO follows (follower_id,target_type,target_id) VALUES (?,?,?)', params);
        else await conn.execute('DELETE FROM follows WHERE id=?', [rows[0].id]);
        return { followed, changed: true };
      });
      if (changed) await cacheBump(targetType === 'user' ? 'home' : 'taxonomy');
      if (changed && followed && targetType === 'user') await notify({
        userId: targetId, actorId: viewer.id, category: 'follow', title: '新粉丝',
        content: viewer.nickname + ' 关注了你', link: '/furid/' + viewer.fur_id, targetType: 'user', targetId: viewer.id,
      }).catch(() => {});
      const row = await one<{ c: number }>('SELECT COUNT(*) c FROM follows WHERE target_type=? AND target_id=?', [targetType, targetId]);
      return ok({ followed, count: row?.c || 0 });
    }
    throw new ApiError(400, '未知操作', 'bad_request');
  } catch (error) { return fail(error); }
}