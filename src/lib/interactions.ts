import type { ResultSetHeader } from 'mysql2';
import { withTransaction } from './db';
import { ApiError } from './http';
import { featureInfo, getSettings } from './settings';

export async function changeReaction(kind:'like'|'favorite'|'comment', userId:number, id:number, desired:unknown, folder?:number) {
  if (desired !== undefined && typeof desired !== 'boolean') throw new ApiError(400,'无效操作');
  const flags = featureInfo(await getSettings());
  const favorite = kind === 'favorite';
  const comment = kind === 'comment';
  const target = comment ? 'comments' : 'contents';
  const count = favorite ? 'favorite_count' : 'like_count';
  const table = comment ? 'comment_likes' : favorite ? 'favorites' : 'likes';
  const where = comment ? 'comment_id=?' : favorite ? 'content_id=?' : "target_type='content' AND target_id=?";
  return withTransaction(async conn => {
    const [rows] = await conn.query<any[]>('SELECT * FROM '+target+' WHERE id=? FOR UPDATE',[id]);
    const row = rows[0];
    if (!row || (comment ? row.status !== 'visible' : row.deleted_at || row.status !== 'published')) throw new ApiError(404,'内容不存在');
    const [existing] = await conn.query<any[]>('SELECT 1 FROM '+table+' WHERE user_id=? AND '+where,[userId,id]);
    const active = typeof desired === 'boolean' ? desired : !existing.length;
    if (active === !!existing.length) return { active, count:row[count], changed:false };
    if (active && !(favorite ? flags.favorite : flags.like)) throw new ApiError(403,'功能已关闭');
    if (active && favorite && folder) {
      const [found] = await conn.query<any[]>('SELECT id FROM favorite_folders WHERE id=? AND user_id=?',[folder,userId]);
      if (!found.length) throw new ApiError(403,'收藏夹不可用');
    }
    const result = active
      ? await conn.query<ResultSetHeader>('INSERT INTO '+table+' SET ?', { user_id:userId, ...(comment ? {comment_id:id} : favorite ? {content_id:id,folder_id:folder || null} : {target_type:'content',target_id:id}) })
      : await conn.execute<ResultSetHeader>('DELETE FROM '+table+' WHERE user_id=? AND '+where,[userId,id]);
    const delta = (active ? 1 : -1) * result[0].affectedRows;
    await conn.execute('UPDATE '+target+' SET '+count+'=GREATEST(0,'+count+'+?) WHERE id=?',[delta,id]);
    return {active,count:Math.max(0,row[count]+delta),changed:!!delta};
  });
}

export async function moderateComment(id:number,status:string) {
  if (!['visible','hidden','pending','rejected'].includes(status)) throw new ApiError(400,'无效评论状态');
  await withTransaction(async conn => {
    const [rows] = await conn.query<any[]>('SELECT content_id,status FROM comments WHERE id=? FOR UPDATE',[id]);
    const row = rows[0];
    if (!row) throw new ApiError(404,'评论不存在');
    if (row.status === status) return;
    await conn.execute('UPDATE comments SET status=? WHERE id=?',[status,id]);
    const delta = Number(status === 'visible') - Number(row.status === 'visible');
    if (delta) await conn.execute('UPDATE contents SET comment_count=GREATEST(0,comment_count+?) WHERE id=?',[delta,row.content_id]);
  });
}
