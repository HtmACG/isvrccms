import type { PoolConnection, ResultSetHeader } from 'mysql2/promise';
import { unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { withTransaction } from './db';
import { ApiError } from './http';

export async function storeMedia(userId: number, quota: number, size: number, buffer: Buffer,
  destination: () => Promise<{ url:string; driver:string; file?:string }>,
  meta: { name:string; kind:string; width:number|null; height:number|null; duration:number|null; ip:string }) {
  let written: string | undefined;
  try {
    return await withTransaction(async conn => {
      const [users] = await conn.query<any[]>('SELECT id FROM users WHERE id=? AND status=1 FOR UPDATE',[userId]);
      if (!users.length) throw new ApiError(403,'账号不可用');
      if (quota > 0) {
        const [used] = await conn.query<any[]>('SELECT COALESCE(SUM(size),0) n FROM media_files WHERE user_id=?',[userId]);
        if (Number(used[0].n) + Math.max(size,buffer.length) > quota) throw new ApiError(403,'云空间容量已达上限');
      }
      const {url,driver,file} = await destination();
      if (file) {
        await writeFile(file,buffer,{ flag:'wx',mode:0o600 });
        written = file;
      }
      const [r] = await conn.query<ResultSetHeader>('INSERT INTO media_files SET ?',
        { ...meta,url,storage_driver:driver,user_id:userId,size:buffer.length });
      return {insertId:r.insertId,url,driver};
    });
  } catch (error) {
    if (written) await unlink(written).catch(()=>console.error('[media] 上传回滚需人工检查'));
    throw error;
  }
}

export async function verifyMedia(conn: PoolConnection, userId: number, urls: string[], driver?: string) {
  for (const url of [...new Set(urls)].sort()) {
    if (!url.startsWith('/uploads/') && !url.startsWith('/api/chat/files/')) continue;
    const [rows] = await conn.query<any[]>('SELECT user_id,storage_driver FROM media_files WHERE url=? FOR UPDATE',[url]);
    if (!rows.some(r => r.user_id === userId && r.storage_driver === (driver || 'local'))) throw new ApiError(403,'附件不存在或不属于本人');
  }
}

export async function deleteMedia(id: number, owner?: number) {
  return withTransaction(async conn => {
    const [rows] = await conn.query<any[]>('SELECT * FROM media_files WHERE id=? FOR UPDATE',[id]);
    const row = rows[0];
    if (!row || (owner && row.user_id !== owner)) throw new ApiError(404,'媒体不存在');
    const url = String(row.url);
    const refs = [
      'media_files WHERE url=? AND id<>?', 'contents WHERE cover=? OR video_url=? OR LOCATE(?,content)>0 OR LOCATE(?,images)>0 OR LOCATE(?,extra)>0',
      'users WHERE avatar=? OR cover=? OR qq_avatar=?', 'messages WHERE media_url=? OR LOCATE(?,quote_snapshot)>0 OR LOCATE(?,content)>0',
      'categories WHERE icon=?', 'forum_boards WHERE icon=?', 'reports WHERE LOCATE(?,images)>0',
      'cert_templates WHERE icon=?', 'conversations WHERE avatar=?', 'banners WHERE image=? OR avatar=?', 'friend_links WHERE logo=?',
      'realname_applications WHERE LOCATE(?,materials)>0', 'cert_applications WHERE LOCATE(?,materials)>0',
      'settings WHERE LOCATE(?,svalue)>0', 'comments WHERE LOCATE(?,content)>0','vote_options WHERE image=?'
    ];
    for (const ref of refs) {
      const [found] = await conn.query<any[]>('SELECT 1 FROM ' + ref + ' LIMIT 1',
        ref.startsWith('media_files') ? [url,id] : Array(ref.split('?').length-1).fill(url));
      if (found.length) throw new ApiError(409,'媒体仍被引用，无法删除');
    }
    if (row.storage_driver === 'local' || row.storage_driver === 'chat') {
      const chat = row.storage_driver === 'chat';
      const root = chat ? 'storage/chat' : 'public/uploads';
      const prefix = chat ? '/api/chat/files/' : '/uploads/';
      if (!url.startsWith(prefix) || !/^[\w./-]+$/.test(url) || url.includes('..')) throw new ApiError(400,'无效文件地址');
      const target = path.resolve(root,url.slice(prefix.length));
      if (!target.startsWith(path.resolve(root) + path.sep)) throw new ApiError(400,'无效文件地址');
      await unlink(target).catch(error => { if (error.code !== 'ENOENT') throw new ApiError(503,'文件删除失败，请重试'); });
    }
    await conn.execute('DELETE FROM media_files WHERE id=?',[id]);
    return { id };
  });
}
