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

  // 模拟仅余一条可推荐的纯文字帖，避免把无效的换批按钮交给用户。
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.route('**/api/home?view=widgets', async route => {
    const response = await route.fetch();
    const json = await response.json();
    json.data.works = [];
    json.data.hot = [];
    await route.fulfill({ response, json });
  });
  let title = '请教一下，风中的沙丘的晨光应该怎样表现？';
  await page.route('**/api/contents?*', async route => {
    if (new URL(route.request().url()).searchParams.get('sort') !== 'hot') return route.continue();
    const response = await route.fetch();
    const json = await response.json();
    json.data.items = json.data.items.slice(0, 6);
    const last = json.data.items.at(-1);
    Object.assign(last, { title, images: [], cover: null, summary: '' });
    last.author.nickname = '很长的昵称'.repeat(15);
    await route.fulfill({ response, json });
  });
  const measureTitle = async () => {
    await page.reload();
    return picks.locator('.sidebar-title').evaluate(async el => {
      await document.fonts.ready;
      const range = document.createRange();
      range.selectNodeContents(el);
      return {
        firstLineSpace: el.clientWidth - range.getClientRects()[0].width,
        lines: el.offsetHeight / parseFloat(getComputedStyle(el).lineHeight),
      };
    });
  };
  assert.equal((await measureTitle()).lines, 1, '无图推荐应放得下 20 字中文标题');
  title = '无图标题'.repeat(7);
  const wrapped = await measureTitle();
  assert.equal(wrapped.lines, 2);
  assert.ok(wrapped.firstLineSpace < 14, '无图标题应当排满首行再换行');
  title = '长标题'.repeat(50);
  assert.equal((await measureTitle()).lines, 2);
  assert.equal(await shuffle.count(), 0);
  assert.equal((await links(picks)).length, 1);
  assert.ok(await picks.locator('a').evaluate(a => a.scrollWidth <= a.clientWidth));
  assert.deepEqual(errors, []);
  console.log('侧栏通过，覆盖换批、与榜单去重、键盘与触摸、10 档宽度、无图长文和候选不足');
} finally {
  await browser.close();
}
