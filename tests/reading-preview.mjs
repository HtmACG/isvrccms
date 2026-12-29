// 在宝塔示例站运行。仅在浏览器中替换边界样例和故障响应，保留 CMS 配置。
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage({
    baseURL: 'http://127.0.0.1:4300', viewport: { width: 1024, height: 1000 },
    hasTouch: true, isMobile: true, reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(12000);
  await page.addInitScript(() => localStorage.setItem('isvrc_agreement_v1', '1'));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  let failVideo = true;
  let release;
  const delay = new Promise(resolve => { release = resolve; });
  const longTitle = '沿着山路记录晨雾散开以后湖面上慢慢出现的倒影';
  await page.route('**/api/common/init', async route => {
    const response = await route.fetch();
    const json = await response.json();
    json.data.blocks.videos.side = [{ id: 'video-test', type: 'videos', enabled: true, limit: 6 }];
    await route.fulfill({ response, json });
  });
  await page.route('**/api/contents?*', async route => {
    const params = new URL(route.request().url()).searchParams;
    const type = params.get('type');
    const limit = Number(params.get('limit'));
    if (type === 'video' && limit === 12 && failVideo) {
      return route.fulfill({ status: 503, json: { message: '测试加载失败' } });
    }
    const response = await route.fetch();
    const json = await response.json();
    const data = json.data;
    if (type === 'article' && limit === 10) {
      await delay;
      Object.assign(data.items[0], { cover: null, images: [], title: longTitle });
      data.items[1].author.nickname = '山谷里的长昵称'.repeat(8);
      data.pagination.totalPages = 23;
    } else if (limit === 6) {
      data.items[0].title = longTitle;
    }
    await route.fulfill({ response, json });
  });
  const checkRank = async name => {
    const rank = page.locator('aside .card-surface').filter({ has: page.getByRole('heading', { name }) });
    const title = rank.locator('.sidebar-title').first();
    await title.waitFor();
    assert.equal(await title.textContent(), longTitle);
    assert.ok(await title.evaluate(async el => {
      await document.fonts.ready;
      const range = document.createRange();
      range.selectNodeContents(el);
      return el.offsetHeight === 2 * parseFloat(getComputedStyle(el).lineHeight) &&
        el.clientWidth - range.getClientRects()[0].width < 14 &&
        el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight &&
        el.parentElement.lastElementChild.getBoundingClientRect().top >= el.getBoundingClientRect().bottom;
    }), name);
  };
  await page.goto('/articles', { waitUntil: 'domcontentloaded' });
  await page.locator('.article-row .skeleton').first().waitFor();
  release();
  const rows = page.locator('article.article-row');
  await rows.first().waitFor();
  await page.evaluate(() => window.scrollBy(0, 850));
  await checkRank('热门文章');
  assert.equal(await rows.first().locator('.article-cover').count(), 0);
  assert.equal(await rows.nth(1).locator('.article-cover').count(), 1);
  const nav = page.locator('.list-pagination');
  for (const width of [1440, 1024, 961, 820, 768, 640, 390, 360, 320]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth), '页面溢出 ' + width);
    assert.ok(await rows.evaluateAll(items => items.every(row => row.scrollWidth <= row.clientWidth)), '文章溢出 ' + width);
    assert.ok(await nav.evaluate(el => {
      const buttons = [...el.querySelectorAll('button')].filter(button => button.offsetWidth);
      return el.scrollWidth <= el.clientWidth && buttons.every(button =>
        button.offsetTop === buttons[0].offsetTop && (innerWidth >= 768 || button.offsetHeight >= 44));
    }), '分页换行或触控区域不足 ' + width);
  }
  await nav.getByRole('button', { name: '下一页' }).tap();
  await nav.locator('[aria-current=page]', { hasText: '2' }).waitFor();
  const first = await rows.first().boundingBox();
  assert.ok(first.y > 50 && first.y < 220, '换页后首项应在导航下方');
  await rows.first().getByRole('button', { name: '更多操作' }).tap();
  await page.getByText('转发', { exact: true }).first().waitFor();
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/videos');
  const retry = page.getByRole('button', { name: '重新加载' });
  await retry.waitFor();
  assert.equal(await page.getByText('暂无视频', { exact: true }).count(), 0);
  failVideo = false;
  await retry.click();
  await page.locator('main a[href^="/video/"]').first().waitFor();
  await checkRank('热门视频');
  await page.goto('/explore');
  const gallery = page.locator('.gallery-item');
  await gallery.first().waitFor();
  const firstPage = await gallery.evaluateAll(links => links.map(a => a.pathname));
  await nav.getByRole('button', { name: '下一页' }).click();
  await nav.locator('[aria-current=page]', { hasText: '2' }).waitFor();
  const secondPage = await gallery.evaluateAll(links => links.map(a => a.pathname));
  assert.ok(secondPage.length && secondPage.every(path => !firstPage.includes(path)));
  assert.ok(await nav.getByRole('button', { name: '下一页' }).isDisabled());
  await nav.getByRole('button', { name: '上一页' }).click();
  await nav.locator('[aria-current=page]', { hasText: '1' }).waitFor();
  assert.deepEqual(await gallery.evaluateAll(links => links.map(a => a.pathname)), firstPage);
  assert.deepEqual(errors, []);
  console.log('阅读回归通过，覆盖多端文章行、延迟加载、榜单、分页、更多操作及视频重试。');
} finally {
  await browser.close();
}
