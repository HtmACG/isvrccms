// 只访问宝塔已部署的示例站，所有页面验收通过后再替换 README 图片。
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const { version } = JSON.parse(await readFile('package.json', 'utf8'));
const readme = await readFile('README.md', 'utf8');
const marker = /\*\*实测版本 [^*]+\*\*/;
assert.match(readme, marker, '找不到 README 实测版本标记');

const pages = [
  ['desktop', 1366, 900, '/', '.feed-list .post-card'],
  ['tablet', 820, 1050, '/', '.feed-list .post-card'],
  ['phone', 390, 844, '/', '.feed-list .post-card'],
  ['gallery', 390, 844, '/explore', '.gallery-item'],
  ['night', 390, 844, '/articles', '.article-channel article'],
];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const results = new Map();
try {
  for (const [name, width, height, path, selector] of pages) {
    const file = 'docs/images/' + name + '.png';
    assert.ok(readme.includes(file), 'README 缺少 ' + file);
    const page = await browser.newPage({
      baseURL: 'http://127.0.0.1:4300', viewport: { width, height },
      isMobile: width < 1024, hasTouch: width < 1024,
      reducedMotion: 'reduce', locale: 'zh-CN', timezoneId: 'Asia/Shanghai',
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('response', r => {
      if (r.status() >= 400) errors.push([r.status(), new URL(r.url()).pathname]);
    });
    await page.addInitScript(dark => {
      localStorage.setItem('isvrc_agreement_v1', '1');
      if (dark) localStorage.setItem('isvrc_theme', 'dark');
    }, name === 'night');
    await page.goto(path);
    await page.locator(selector).first().waitFor();
    await page.waitForLoadState('networkidle');
    await page.waitForFunction(() => ![...document.querySelectorAll('.skeleton,[aria-busy=true]')]
      .some(el => el.offsetHeight && el.getBoundingClientRect().top < innerHeight && el.getBoundingClientRect().bottom > 0));
    const layout = () => page.evaluate(async () => {
      await document.fonts.ready;
      const visible = [...document.images].filter(img => img.offsetWidth &&
        img.getBoundingClientRect().top < innerHeight && img.getBoundingClientRect().bottom > 0);
      await Promise.all(visible.map(img => img.decode()));
      return [document.body.innerText, ...[...document.querySelectorAll('header, nav, main, article, img')]
        .map(el => el.getBoundingClientRect().toJSON())];
    });
    let last = await layout();
    for (let attempt = 0; attempt < 10; attempt++) {
      await page.waitForTimeout(450);
      const current = await layout();
      if (JSON.stringify(current) === JSON.stringify(last)) break;
      assert.ok(attempt < 9, name + ' 页面未稳定');
      last = current;
    }
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('dark')), name === 'night');
    assert.ok(await page.evaluate(() => Math.max(document.body.scrollWidth, document.documentElement.scrollWidth) <= innerWidth), name + ' 横向溢出');
    results.set(file, await page.screenshot({ animations: 'disabled' }));
    assert.deepEqual(errors, [], name + ' 加载错误 ' + JSON.stringify(errors));
    console.log(name, width, height);
    await page.close();
  }
} finally {
  await browser.close();
}
for (const [file, png] of results) await writeFile(file, png);
await writeFile('README.md', readme.replace(marker, '**实测版本 ' + version + '**'));
