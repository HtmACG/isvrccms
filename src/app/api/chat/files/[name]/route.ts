import { voiceCutoff } from '@/lib/voice';
import type { NextRequest } from 'next/server';
import { currentUser, fail, notFound } from '@/lib/http';
import { one } from '@/lib/db';
import { serveUpload } from '@/lib/serve-upload';

export async function GET(request: NextRequest, { params }: { params: Promise<{ name:string }> }) {
  try {
    const viewer = await currentUser(request);
    const {name} = await params;
    if (!viewer || !/^[a-f0-9-]+\.[a-z0-9]+$/.test(name)) throw notFound();
    // 私信图片与语音同样只保留 24 小时：上传文件超过有效期后，无论本人还是会话成员都不可再读取。
    const file = await one(`SELECT f.id FROM media_files f WHERE f.url=? AND f.storage_driver='chat' AND f.created_at>${voiceCutoff}
      AND ((f.kind='image' AND f.user_id=?) OR EXISTS (SELECT 1 FROM messages m JOIN conversation_members cm ON cm.conversation_id=m.conversation_id
        WHERE m.media_url=f.url AND m.status='sent' AND cm.user_id=?
        AND ((f.kind='audio' AND m.msg_type='voice' AND m.created_at>${voiceCutoff})
          OR (f.kind='image' AND m.msg_type='image' AND m.created_at>${voiceCutoff}))
        AND NOT EXISTS (SELECT 1 FROM chat_message_hides h WHERE h.user_id=cm.user_id AND h.message_id=m.id)))`,
      ['/api/chat/files/'+name,viewer.id,viewer.id]);
    if (!file) throw notFound();
    const response = await serveUpload(request,[name],true);
    response.headers.set('Cache-Control','private, no-store');
    return response;
  } catch (e) { return fail(e); }
}
