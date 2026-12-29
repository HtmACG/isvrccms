// 访问已部署的示例站，检查侧栏推荐不与榜单重叠，换批不重复取数。
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage({
    baseURL: 'http://127.0.0.1:4300', viewport: { width: 1366, height: 900 },
    reducedMotion: 'reduce', hasTouch: true,
  });
  page.setDefaultTimeout(12000);
  await page.addInitScript(() => localStorage.setItem('isvrc_agreement_v1', '1'));
  const requests = [], errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', req => {
    const url = new URL(req.url());
    if (url.pathname === '/api/contents' && url.searchParams.get('sort') === 'hot') requests.push(url);
  });
  const side = page.locator('.community .sticky-side');
  const card = name => side.locator('.card-surface').filter({ has: page.getByRole('heading', { name }) });
  const picks = card('随便看看');
  const ranking = card('热门帖子');
  const links = section => section.locator('a').evaluateAll(rows => rows.map(a => a.pathname));
  const shuffle = picks.getByRole('button', { name: '换一批' });

  await page.goto('/');
  await shuffle.waitFor();
  await ranking.locator('a').first().waitFor();
  const ranked = await links(ranking);
  assert.equal(new Set(ranked).size, 5);
  const initialHeight = (await picks.boundingBox()).height;
  let previous = [];
  for (let n = 0; n < 7; n++) {
    const batch = await links(picks);
    assert.equal(new Set(batch).size, 5);
    assert.ok(batch.every(link => !ranked.includes(link) && !previous.includes(link)));
    assert.deepEqual(await links(ranking), ranked);
    assert.equal((await picks.boundingBox()).height, initialHeight);
    previous = batch;
    if (n % 2) await shuffle.press('Enter');
    else await shuffle.tap();
  }
  assert.equal(requests.length, 1);

  for (const width of [1440, 1280, 1250, 1200, 1100, 1024, 1023, 820, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await side.isVisible(), width >= 1024);
    if (width < 1024) continue;
    const rail = await page.locator('.site-edge-tools').boundingBox();
    const bounds = await side.boundingBox();
    assert.ok(bounds.x + bounds.width < rail.x, '工具栏覆盖侧栏 ' + width);
    assert.ok(await side.evaluate(el => el.scrollWidth <= el.clientWidth &&
      [...el.querySelectorAll('.sidebar-story')].every(a => a.scrollWidth <= a.clientWidth && a.offsetHeight >= 44)));
  }

  // 固定榜单与仅余的一条推荐，分别验证排名、缩略图和纯文字占用的宽度。
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.route('**/api/home?view=widgets', async route => {
    const response = await route.fetch();
    const json = await response.json();
    json.data.works = [];
    json.data.hot = [];
    await route.fulfill({ response, json });
  });
  let title = '请教一下，风中的沙丘的晨光应该怎样表现？';
  let cover = null;
  await page.route('**/api/contents?*', async route => {
    if (new URL(route.request().url()).searchParams.get('sort') !== 'hot') return route.continue();
    const response = await route.fetch();
    const json = await response.json();
    json.data.items = json.data.items.slice(0, 6);
    json.data.items[0].title = '山间列车的晨光练习，哪一笔最难取舍？';
    json.data.items[1].title = '热门标题'.repeat(7);
    json.data.items[2].title = '长标题'.repeat(50);
    const last = json.data.items.at(-1);
    Object.assign(last, { title, images: [], cover, summary: '' });
    last.author.nickname = '很长的昵称'.repeat(15);
    await route.fulfill({ response, json });
  });
  const measureTitle = (section, index = 0) =>
    section.locator('.sidebar-title').nth(index).evaluate(async el => {
      await document.fonts.ready;
      const range = document.createRange();
      range.selectNodeContents(el);
      return {
        firstLineSpace: el.clientWidth - range.getClientRects()[0].width,
        lines: el.offsetHeight / parseFloat(getComputedStyle(el).lineHeight),
      };
    });
  await page.reload();
  assert.equal((await measureTitle(ranking)).lines, 1, '带排名的 18 字标题应完整显示在一行');
  const rankedLong = await measureTitle(ranking, 1);
  assert.equal(rankedLong.lines, 2);
  assert.ok(rankedLong.firstLineSpace < 14, '热门标题应排满首行再换行');
  assert.equal((await measureTitle(ranking, 2)).lines, 2);
  assert.equal((await measureTitle(picks)).lines, 1, '无图推荐应放得下 20 字中文标题');
  title = '无图标题'.repeat(7);
  await page.reload();
  const wrapped = await measureTitle(picks);
  assert.equal(wrapped.lines, 2);
  assert.ok(wrapped.firstLineSpace < 14, '无图标题应当排满首行再换行');
  title = '长标题'.repeat(50);
  await page.reload();
  assert.equal((await measureTitle(picks)).lines, 2);
  cover = '/brand/small/mascot-head.webp';
  title = '风车的留白练习，哪一笔最难取舍？';
  await page.reload();
  await picks.locator('img').waitFor();
  assert.equal((await measureTitle(picks)).lines, 1, '带图推荐应放得下 16 字标题');
  title = '有图标题'.repeat(6);
  await page.reload();
  const withCover = await measureTitle(picks);
  assert.equal(withCover.lines, 2);
  assert.ok(withCover.firstLineSpace < 14, '带图标题应排满首行再换行');
  assert.equal(await shuffle.count(), 0);
  assert.equal((await links(picks)).length, 1);
  assert.ok(await picks.locator('a').evaluate(a => a.scrollWidth <= a.clientWidth));
  assert.deepEqual(errors, []);
  console.log('侧栏通过，覆盖换批、去重、键盘与触摸、10 档宽度、热门及有图和无图标题、候选不足');
} finally {
  await browser.close();
}
