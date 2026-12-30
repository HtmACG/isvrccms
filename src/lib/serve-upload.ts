import { localMediaPath } from './upload-files';
import { stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { Readable } from 'node:stream';
import path from 'node:path';


const types = new Map(Object.entries({
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', m4v: 'video/mp4',
  mp3: 'audio/mpeg', ogg: 'audio/ogg', m4a: 'audio/mp4', wav: 'audio/wav', aac: 'audio/aac',
}));

// The caller authorizes private chat files before resolving their paths.
export async function serveUpload(request: Request, parts: string[], chat=false) {
  const ext = path.extname(parts.at(-1) || '').slice(1).toLowerCase();
  const type = chat && ext === 'webm' ? 'audio/webm' : types.get(ext);
  const missing = () => new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  const file = type && await localMediaPath(parts, chat);
  if (!file) return missing();
  const info = await stat(file).catch(() => null);
  if (!info?.isFile() || !info.size) return missing();
  const headers = new Headers({ 'Content-Type': type, 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff' });
  headers.set('Cache-Control', chat ? 'private, no-store' : 'public, max-age=300, must-revalidate');
  if (!chat) {
    const etag = 'W/"' + info.size + '-' + info.mtimeMs + '"';
    headers.set('ETag', etag);
    if (request.headers.get('if-none-match') === etag) return new Response(null, { status:304, headers });
  }
  const range = request.headers.get('range');
  let start = 0, end = info.size - 1;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match && (match[1] || match[2])) {
      start = match[1] ? Number(match[1]) : Math.max(0, info.size - Number(match[2]));
      if (match[1] && match[2]) end = Math.min(end, Number(match[2]));
    } else start = info.size;
    if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + info.size } });
    headers.set('Content-Range', `bytes ${start}-${end}/${info.size}`);
  }
  headers.set('Content-Length', String(end - start + 1));
  const body = request.method === 'HEAD' ? null : Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream;
  return new Response(body, { status: range ? 206 : 200, headers });
}
