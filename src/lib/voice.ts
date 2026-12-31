import { unlink } from 'node:fs/promises';
import path from 'node:path';
import { query, withTransaction } from './db';

// 私信媒体（图片 / 语音）统一保留 24 小时。用数据库时钟统一文件读取、消息展示和后台回收的截止时间。
export const voiceCutoff = 'NOW() - INTERVAL 24 HOUR';
export const voiceTTL = `CASE WHEN m.msg_type IN ('voice','image') THEN IF(m.media_url IS NULL,0,
  GREATEST(0,TIMESTAMPDIFF(MICROSECOND,NOW(3),m.created_at + INTERVAL 24 HOUR) DIV 1000)) END AS voice_ttl_ms`;

// 兼容旧版一份附件被多次引用的情况，最后一条有效引用到期后再删除文件；未发送的孤立上传同样按上传时间回收。
const disposable = `f.storage_driver='chat' AND f.created_at<=${voiceCutoff}
  AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.media_url=f.url AND m.created_at>${voiceCutoff})`;

export async function cleanVoiceFiles() {
  const rows = await query<{id:number}>(`SELECT f.id FROM media_files f WHERE ${disposable} ORDER BY f.id LIMIT 100`);
  for (const {id} of rows) {
    try {
      await withTransaction(async conn => {
        const [files] = await conn.query<any[]>(`SELECT f.url FROM media_files f WHERE f.id=? AND ${disposable} FOR UPDATE`, [id]);
        const url = files[0]?.url;
        if (!url) return;
        const name = /^\/api\/chat\/files\/([a-f0-9-]+\.[a-z0-9]+)$/.exec(url)?.[1];
        if (!name) throw Error('无效会话媒体路径');
        try { await unlink(path.resolve('storage/chat', name)); }
        catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
        await conn.execute(`UPDATE messages SET media_url=NULL,duration=0,content='' WHERE msg_type IN ('voice','image') AND media_url=? AND created_at<=${voiceCutoff}`,[url]);
        await conn.execute('DELETE FROM media_files WHERE id=?',[id]);
      });
    } catch { console.error('[cms] 私信媒体回收失败，下轮重试',id); }
  }
}
