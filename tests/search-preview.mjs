// 只读复测本机宝塔示例站，使用与站点相同的 .env 进行独立结果核对。
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { db } from '../src/lib/db.ts';

const baseURL = 'http://127.0.0.1:4300';
async function search(params) {
  const response = await fetch(baseURL + '/api/search?' + new URLSearchParams(params));
  assert.equal(response.status, 200);
  return (await response.json()).data;
}

try {
  for (const [q, kind, sort, order] of [
    ['画面', 'all', 'default', 'view_count'],
    ['水', 'work', 'default', 'view_count'],
    ['画面', 'article', 'new', 'COALESCE(published_at,created_at)'],
    ['山', 'all', 'hot', 'like_count'],
  ]) {
    const [expected] = await db().query(`SELECT id FROM contents WHERE status='published' AND deleted_at IS NULL
      AND (visibility='public' OR visibility='' OR visibility IS NULL)
      AND (title LIKE ? OR summary LIKE ? OR content LIKE ?) AND (?='all' OR type=?)
      ORDER BY ${order} DESC, id DESC`, [q, q, q].map(word => '%' + word + '%').concat(kind, kind));
    const ids = [];
    let page = 1;
    while (true) {
      const { pagination, contents } = await search({ q, kind, sort, page, tab: 'contents' });
      assert.equal(pagination.total, expected.length);
      assert.equal(pagination.page, page);
      assert.equal(pagination.totalPages, Math.max(1, Math.ceil(expected.length / 20)));
      ids.push(...contents.map(c => c.id));
      if (page++ >= pagination.totalPages) break;
    }
    assert.deepEqual(ids, expected.map(row => row.id));
  }
  assert.ok((await search({ q: '林间小鹿', tab: 'users' })).users.some(user => user.nickname === '林间小鹿'));
  assert.ok((await search({ q: '画', tab: 'tags' })).tags.some(tag => tag.name.includes('画')));
  const legacy = await search({ q: '画面' });
  assert.ok(legacy.contents.length && Array.isArray(legacy.users) && Array.isArray(legacy.tags));
  const one = await search({ q: '画面', kind: 'unknown', sort: 'unknown', page: '1.5', tab: 'contents' });
  assert.deepEqual(one.contents, legacy.contents);
  const last = await search({ q: '画面', tab: 'contents', page: 9999999 });
  assert.equal(last.pagination.page, last.pagination.totalPages);
  assert.equal((await search({ q: '画面', kind: 'work', tab: 'contents' })).pagination.total, 0);
  console.log('数据库匹配、排序、分页、边界和旧接口通过');
} finally {
  await db().end();
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage({ baseURL, hasTouch: true, isMobile: true, reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(12000);
  await page.addInitScript(() => localStorage.setItem('isvrc_agreement_v1', '1'));
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const idle = { waitUntil: 'networkidle' };
  const button = name => page.getByRole('button', { name, exact: true }).first();
  const text = name => page.getByText(name, { exact: true }).first();
  const links = page.locator('.search-view a:has(h2)');
  await page.goto('/search?q=画面', idle);
  const touchHeights = await page.locator('.search-tools button').evaluateAll(buttons => buttons.map(b => b.getBoundingClientRect().height));
  assert.ok(touchHeights.length && touchHeights.every(height => height >= 44));
  await button('图文').click();
  await text('没有找到相关内容').waitFor();
  await button('全部').click();
  await links.first().waitFor();
  await page.locator('.list-pagination').getByRole('button', { name: '下一页' }).click();
  await page.locator('.list-pagination [aria-current=page]', { hasText: '2' }).waitFor();
  const link = await links.first().getAttribute('href');
  await page.reload(idle);
  assert.equal(await links.first().getAttribute('href'), link);
  await button('最新发布').click();
  await page.locator('.list-pagination [aria-current=page]', { hasText: '1' }).waitFor();
  assert.equal(new URL(page.url()).searchParams.has('page'), false);
  await button('用户').click();
  await text('没有找到相关用户').waitFor();
  await button('词条').click();
  await text('没有找到相关词条').waitFor();
  await button('内容').click();
  await links.first().waitFor();
  for (const width of [320, 360, 390, 640, 768, 820, 1366]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth && [...document.querySelectorAll('.search-view .stat-num')].every(el => el.scrollWidth <= el.clientWidth + 1)), '溢出 ' + width);
  }
  console.log('筛选恢复、翻页刷新、标签切换与窄屏布局通过');

  const url = '**/api/contents/807?preview=*';
  let status = 503;
  await page.route(url, route => status ? route.fulfill({ status, json: { message: '测试' } }) : route.continue());
  for (const [code, label] of [[401, '请先登录'], [403, '暂无查看权限'], [404, '内容不可用'], [503, '内容暂时无法加载']]) {
    status = code;
    await page.goto('/detail/807', idle);
    await text(label).waitFor();
    assert.equal(await button('重新加载').isVisible(), code === 503);
  }
  status = 0;
  await button('重新加载').click();
  await button('预览配图 1').waitFor();
  await page.goto('/explore', idle);
  const work = page.locator('.gallery-item').first();
  const id = (await work.getAttribute('href')).split('/').pop();
  await page.route('**/api/contents/' + id + '?preview=*', route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await work.click();
  await text('内容暂时无法加载').waitFor();
  await button('重新加载').click();
  await page.getByRole('dialog', { name: '图文详情' }).locator('img').first().waitFor();
  assert.deepEqual(errors, []);
  console.log('详情登录、权限、不可见和原地重试通过');
} finally {
  await browser.close();
}
