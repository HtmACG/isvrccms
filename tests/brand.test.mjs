import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, stat } from 'node:fs/promises';
import sharp from 'sharp';

test('默认头像和贴纸缩略图保持透明、比例和显示清晰度', async () => {
  const stickers = await readdir('public/brand/stickers');
  const assets = ['mascot-head.png', ...stickers.filter(n=>n.endsWith('.png')).map(n=>'stickers/'+n)];
  for (const name of assets) {
    const original = 'public/brand/'+name;
    const preview = 'public/brand/small/'+name.replace(/\.png$/,'.webp');
    const source = await sharp(original).metadata();
    const image = await sharp(preview).metadata();
    assert.equal(image.hasAlpha,source.hasAlpha,name);
    assert.equal(image.format,'webp');
    assert.equal(image.width * source.height, image.height * source.width,name);
    assert.ok(image.width >= (name==='stickers/guard.png' ? 384 : 192),name);
    assert.ok((await stat(preview)).size < (await stat(original)).size / 4,name);
  }
});
