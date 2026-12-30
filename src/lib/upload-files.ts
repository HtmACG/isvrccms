import { realpath } from 'node:fs/promises';
import path from 'node:path';

const formats = new Map(Object.entries({
  jpg: ['image/jpeg','image/pjpeg'], jpeg: ['image/jpeg','image/pjpeg'],
  png: ['image/png'], gif: ['image/gif'], webp: ['image/webp'],
  mp4: ['video/mp4'], m4v: ['video/mp4','video/x-m4v'], mov: ['video/quicktime'],
  webm: ['video/webm','audio/webm'], ogg: ['audio/ogg'], m4a: ['audio/mp4','audio/x-m4a','audio/m4a'],
  wav: ['audio/wav','audio/x-wav','audio/wave'], aac: ['audio/aac','audio/x-aac'], mp3: ['audio/mpeg','audio/mp3'],
}));

// Browser MIME is advisory. The upload handlers also verify the actual bytes.
export function uploadExtension(file: Pick<File,'name'|'type'>) {
  const ext = /\.([a-z0-9]+)$/i.exec(file.name)?.[1].toLowerCase() || '';
  return formats.get(ext)?.includes(file.type.split(';')[0].toLowerCase().trim()) ? ext : '';
}

export async function localMediaPath(parts: string[], chat = false) {
  if (!parts.length || parts.some(part => !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(part))) return null;
  for (const dir of chat ? ['storage/chat'] : ['storage/uploads','public/uploads']) {
    const candidate = path.resolve(dir, ...parts);
    const file = await realpath(candidate).catch(() => null);
    if (file) return file === candidate ? file : null;
  }
  return null;
}
