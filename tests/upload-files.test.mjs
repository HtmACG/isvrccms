import test from 'node:test';
import assert from 'node:assert/strict';
import { uploadExtension, localMediaPath } from '../src/lib/upload-files.ts';

test('上传类型、浏览器录音兼容与目录边界', async () => {
  for (const [name,type,ext] of [['作品.JPG','image/jpeg','jpg'],['voice.webm','audio/webm;codecs=opus','webm'],
    ['voice.m4a','audio/mp4','m4a'],['a.gif','image/png',''],['a.png','text/plain',''],['png','image/png','']]) {
    assert.equal(uploadExtension({name,type}),ext);
  }
  for(const parts of [[],['.'],[''],['a/b'],['..']]) assert.equal(await localMediaPath(parts),null);
});
