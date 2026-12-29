// 原图更新后在项目根目录执行 node scripts/brand-thumbs.mjs，并提交生成的静态资源。
import { mkdir, readdir } from 'node:fs/promises';
import sharp from 'sharp';

const dir = 'public/brand';
await mkdir(dir + '/small/stickers', { recursive: true });

async function resize(name, width) {
  await sharp(dir + '/' + name + '.png')
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 90, alphaQuality: 100 })
    .toFile(dir + '/small/' + name + '.webp');
}

await resize('mascot-head', 256);
for (const file of await readdir(dir + '/stickers')) {
  if (!file.endsWith('.png')) continue;
  // 评论和表情选择器最大 64px。拦截页插图最大 192px。
  await resize('stickers/' + file.slice(0, -4), file === 'guard.png' ? 512 : 192);
}
