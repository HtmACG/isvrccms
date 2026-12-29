// 使用已由宝塔启动的示例站。只在测试页面内模拟触摸、输入法和软键盘可视高度。
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage({
    baseURL: 'http://127.0.0.1:4300', viewport: { width: 390, height: 844 },
    isMobile: true, hasTouch: true, reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(10000);
  await page.addInitScript(() => localStorage.setItem('isvrc_agreement_v1', '1'));
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname === '/api/contents') requests.push(url.searchParams.get('q'));
  });
  const idle = { waitUntil: 'networkidle' };
  const button = name => page.getByRole('button', { name, exact: true }).first();
  const checkScroll = y => page.waitForFunction(y => Math.abs(scrollY - y) < 4, y);

  await page.goto('/articles', idle);
  await page.locator('.seg-tabs button:has-text("最新")').click();
  const nav = page.locator('.list-pagination');
  await nav.getByRole('button', { name: '下一页' }).click();
  const page2 = nav.locator('[aria-current=page]', { hasText: '2' });
  await page2.waitFor();
  const links = page.locator('.article-channel article h2 a');
  const ids = () => links.evaluateAll(rows => rows.map(a => a.pathname));
  const expected = await ids();
  await links.nth(4).evaluate(a => a.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const top = await page.evaluate(() => scrollY);
  const count = requests.length;
  await links.nth(4).click();
  await page.waitForURL('**/article/*', idle);
  await page.goBack(idle);
  await page2.waitFor();
  await checkScroll(top);
  assert.deepEqual(await ids(), expected);
  assert.equal(requests.length, count, '命中缓存时应复用文章列表');
  await page.reload(idle);
  await page2.waitFor();
  await checkScroll(top);
  assert.deepEqual(await ids(), expected);
  await page.locator('.seg-tabs button:has-text("全部")').click();
  await nav.locator('[aria-current=page]', { hasText: '1' }).waitFor();
  assert.equal(new URL(page.url()).search, '');
  console.log('文章返回、刷新、缓存、切换排序通过');

  await page.goto('/videos', idle);
  const input = page.getByPlaceholder('搜索内容', { exact: true }).filter({ visible: true }).first();
  requests.length = 0;
  await input.dispatchEvent('compositionstart');
  await input.fill('lin');
  await page.waitForTimeout(450);
  assert.deepEqual(requests, []);
  await input.fill('临水');
  await input.dispatchEvent('compositionend');
  await input.fill('临水小城');
  await input.press('Enter');
  await page.waitForTimeout(500);
  assert.deepEqual(requests, ['临水小城']);
  await page.reload(idle);
  assert.equal(await input.inputValue(), '临水小城');
  const reset = page.waitForResponse(r => new URL(r.url()).pathname === '/api/contents' && !new URL(r.url()).searchParams.has('q'));
  await input.fill('');
  await page.waitForURL(url => !url.searchParams.has('q'), idle);
  await reset;
  assert.equal(requests.at(-1), null);
  // 延迟第一次请求，确认下一次输入会中止它，迟到的数据不能覆盖新结果。
  const slow = request => new URL(request.url()).searchParams.get('q') === '山路';
  let release;
  const blocked = new Promise(resolve => { release = resolve; });
  await page.route('**/api/contents?*', async route => {
    if (slow(route.request())) await blocked;
    await route.continue();
  });
  const started = page.waitForRequest(slow);
  const aborted = page.waitForEvent('requestfailed', { predicate: slow });
  await input.fill('山路');
  await started;
  await input.fill('临水小城');
  await page.locator('main a[href^="/video/"]').first().waitFor();
  release();
  await aborted;
  assert.equal(new URL(page.url()).searchParams.get('q'), '临水小城');
  await page.goto('/search?q=画面', idle);
  const article = page.locator('.search-view button').filter({ hasText: /^文章/ }).first();
  await article.click();
  await button('最新发布').click();
  await page.reload(idle);
  assert.ok(await article.evaluate(e => e.classList.contains('bg-accent')));
  assert.equal(new URL(page.url()).searchParams.get('sort'), 'new');
  console.log('中文输入、搜索去重、清空和筛选通过');

  await page.goto('/detail/807', idle);
  await button('预览配图 1').click();
  const dialog = page.getByRole('dialog', { name: '图片预览' });
  await dialog.locator('img').first().evaluate(img => img.decode());
  const client = await page.context().newCDPSession(page);
  const touch = (type, xs) => client.send('Input.dispatchTouchEvent', {
    type, touchPoints: xs.map((x, id) => ({ x, y: 420, id })),
  });
  async function gesture(from, to) {
    await touch('touchStart', from);
    for (let i = 1; i <= 5; i++) {
      await touch('touchMove', from.map((x, j) => x + (to[j] - x) * i / 5));
      await page.waitForTimeout(35);
    }
    await touch('touchEnd', []);
  }
  const ratio = value => dialog.getByText(value, { exact: true }).waitFor();
  await gesture([155, 235], [115, 275]);
  await ratio('200%');
  assert.equal(await page.evaluate(() => visualViewport.scale), 1);
  await gesture([305], [40]);
  await ratio('1 / 3');
  await button('适应屏幕').click();
  await ratio('100%');
  await gesture([305], [40]);
  await ratio('2 / 3');
  for (const value of ['250%', '100%']) {
    await page.touchscreen.tap(195, 420);
    await page.touchscreen.tap(195, 420);
    await ratio(value);
  }
  await button('关闭预览').click();
  await dialog.waitFor({ state: 'hidden' });
  console.log('捏合、平移、切图、双击和关闭通过');

  await page.goto('/articles', idle);
  await page.locator('header').getByRole('button', { name: '登录', exact: true }).click();
  const password = page.locator('[role=dialog] input[type=password]');
  await password.focus();
  const resize = h => page.evaluate(height => {
    Object.defineProperty(visualViewport, 'height', { configurable: true, value: height });
    visualViewport.dispatchEvent(new Event('resize'));
  }, h);
  await resize(365);
  assert.ok(await password.evaluate(el => el.getBoundingClientRect().bottom <= visualViewport.height));
  const login = page.locator('.auth-sheet button[type=submit]');
  assert.ok(await login.evaluate(el => el.getBoundingClientRect().bottom <= visualViewport.height));
  await resize(844);
  await page.waitForFunction(el => el.getBoundingClientRect().bottom > 380, await password.elementHandle());
  await page.keyboard.press('Escape');
  await password.waitFor({ state: 'hidden' });
  assert.deepEqual(errors, []);
  console.log('软键盘可视高度变化和弹窗关闭通过');
} finally {
  await browser.close();
}
