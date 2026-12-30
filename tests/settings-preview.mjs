// 浏览器内使用示例资料，拦截保存请求，不修改任何真实用户。
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const page = await browser.newPage({
  baseURL: process.env.CMS_TEST_LOCAL === '1' ? 'http://127.0.0.1:14327' : 'http://127.0.0.1:4300', viewport: { width: 1280, height: 800 },
  hasTouch: true, reducedMotion: 'reduce'
});
page.setDefaultTimeout(9000);
await page.addInitScript(() => localStorage.setItem('isvrc_agreement_v1', '1'));
let profile = {
  id: 97, fur_id: 23018, nickname: '测试用户'.repeat(7), username: 'community_preview',
  role: 'user', status: 1, birthday: '1999-05-18', gender: 0, bio: '个人说明'.repeat(49),
  user_tags: '标签一,标签二,标签三,标签四,标签五', email: 'long-address-for-layout-checks@example.com'
};
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const changes = [];
await page.route('**/api/**', route => {
  const request = route.request();
  const path = new URL(request.url()).pathname;
  const reply = data => route.fulfill({ json: { code: 200, message: 'ok', data } });
  if (path === '/api/auth/me') return reply(profile);
  // 空白验收库没有板块，提供一个测试选项以覆盖发帖选择框。
  if (process.env.CMS_TEST_LOCAL === '1' && path === '/api/boards') return reply([{ id: 1, name: '验收板块', slug: 'qa' }]);
  if (path === '/api/me/oauth') return reply({ configured: false, bound: false });
  if (path === '/api/me/profile' && request.method() === 'PATCH') {
    changes.push(request.postDataJSON());
    profile = { ...profile, ...changes.at(-1) };
    return reply(profile);
  }
  if (request.method() !== 'GET') return route.abort();
  if (path.includes('notifications') || path.startsWith('/api/chat/')) return reply({ unread: 0, items: [] });
  if (path === '/api/me/list/reports') return reply([]);
  return route.continue();
});

const panel = page.getByRole('dialog', { name: '个人设置' });
const button = name => panel.getByRole('button', { name, exact: true });
const gender = panel.getByRole('combobox', { name: '性别' });
const inBounds = async locator => {
  await locator.waitFor({state: 'visible'});
  await locator.evaluate(node => new Promise(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  }));
  const box = await locator.boundingBox();
  const { width, height } = page.viewportSize();
  assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 1 &&
    box.y + box.height <= height + 1, JSON.stringify({ box, width, height }));
};
try {
  await page.goto('/settings');
  await panel.waitFor();
  await page.waitForURL('**/');
  for (const [width, height] of [[1366,850], [820,980], [768,540], [844,390]]) {
    await page.setViewportSize({ width, height });
    await inBounds(panel);
    await inBounds(button('保存'));
    await gender.click();
    await inBounds(page.getByRole('listbox'));
    await page.keyboard.press('Escape');
    await page.getByRole('listbox').waitFor({ state: 'hidden' });
    assert.ok(await panel.isVisible());
    for (const tab of ['账户设置', '隐私设置', '通知设置', '我的举报', '基本资料']) {
      await button(tab).click();
      assert.ok(await panel.evaluate(el => [el, ...el.querySelectorAll('.scroll-thin')].every(node => node.scrollWidth <= node.clientWidth + 1)), tab);
    }
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await gender.click();
  await page.getByRole('option', { name: '女' }).click();
  await panel.locator('input[type=date]').fill('2000-02-29');
  await panel.getByRole('textbox', { name: '昵称' }).fill('林间小鹿');
  const save = () => Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/auth/me')), button('保存').click()
  ]);
  await page.keyboard.press('Escape');
  const guard = page.getByRole('dialog', { name: '有未保存的修改' });
  await guard.getByText('继续编辑').click();
  await guard.waitFor({ state: 'hidden' });
  assert.equal(changes.length, 0);
  await save();
  assert.deepEqual(Object.keys(changes.at(-1)).sort(), ['birthday', 'gender', 'nickname']);
  assert.equal(changes.at(-1)?.gender, 2);
  assert.equal(changes.at(-1)?.birthday, '2000-02-29');
  assert.equal(changes.at(-1)?.nickname, '林间小鹿');
  await button('隐私设置').click();
  await panel.getByRole('switch', { name: '隐藏喜欢列表' }).click();
  await save();
  assert.deepEqual(changes.at(-1), { hide_likes: 1 });
  await button('通知设置').click();
  const like = panel.getByRole('switch', { name: '点赞' });
  assert.equal(await like.getAttribute('aria-checked'), 'true');
  await Promise.all([
    page.waitForResponse(r => r.url().endsWith('/api/auth/me')),
    panel.getByText('作品和动态收到新的喜欢').click(),
  ]);
  assert.deepEqual(changes.at(-1), { notify_like: 0 });
  assert.equal(await like.getAttribute('aria-checked'), 'false');
  const layout = await page.evaluate(() => document.documentElement.clientWidth);
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => document.documentElement.clientWidth), layout);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/settings');
  const hidden = page.getByRole('button', { name: '保密' });
  await hidden.waitFor();
  for (const width of [320, 360, 390, 430, 600]) {
    await page.setViewportSize({ width, height: 720 });
    await inBounds(hidden);
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('main section, main section button:not([role=switch])')].every(el => el.scrollWidth <= el.clientWidth + 1)));
  }
  await hidden.tap();
  assert.equal(await hidden.getAttribute('aria-pressed'), 'true');
  await page.goto('/publish/post');
  for (const width of [320, 1366]) {
    await page.setViewportSize({ width, height: 800 });
    for (const [name, selection] of [['分类', '选择分类'], ['社区板块', '不归属板块'], ['可见范围', '仅自己'], ['声明', '无声明']]) {
      const field = page.getByRole('combobox', { name, exact: true });
      await field.click();
      await inBounds(page.getByRole('listbox'));
      await page.getByRole('option', { name: selection, exact: true }).click();
      assert.equal(await field.textContent(), selection);
    }
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  }
  assert.deepEqual(errors, []);
  console.log('个人设置通过，覆盖 9 档视口、长资料、选项切换、键盘关闭及模拟保存');
} finally {
  await browser.close();
}
