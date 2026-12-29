// 只读访问宝塔预览站。故障、慢请求和写入由浏览器拦截，运行不依赖示例库的帖子编号。
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const p = await browser.newPage({
  baseURL: 'http://127.0.0.1:4300', viewport: { width: 320, height: 640 },
  hasTouch: true, isMobile: true, reducedMotion: 'reduce'
});
p.setDefaultTimeout(8000);
const errors = [];
p.on('pageerror', e => errors.push(e.message));
p.on('dialog', dialog => dialog.accept());
await p.addInitScript(() => localStorage.setItem('isvrc_agreement_v1', '1'));
const user = { id: 97, fur_id: 23018, nickname: '林间小鹿', role: 'creator', status: 1 };
const author = { ...user, id: 98, fur_id: 23019, nickname: '湖边写生'.repeat(7) };
const content = { id: 21, type: 'post', status: 'published', title: '画一幅湖边的晚霞', content: '薄雾刚散。', author,
  images: [], liked: false, favorited: false, like_count: 3, favorite_count: 1, allow_comment: true,
  comment_count: 1, published_at: '2026-01-01' };
const comments = [{ id: 11, content: '喜欢这里的光影', user: author, created_at: '2026-01-02' }];
const auth = Promise.withResolvers(), upload = Promise.withResolvers(), like = Promise.withResolvers();
let likes = 0, drafts = 0, replies = 0;
await p.route('**/api/**', async route => {
  const req = route.request(), path = new URL(req.url()).pathname;
  const reply = data => route.fulfill({ json: { code: 200, data } });
  const fail = message => route.fulfill({ status: 503, json: { code: 503, message } });
  if (path === '/api/common/ip-meta') return reply({ location: '示例' });
  if (path === '/api/auth/me') { await auth.promise; return reply(user); }
  if (path === '/api/me/relations') return reply({ following: [], followers: [] });
  if (path === '/api/users/98') return reply({ user: author, contents: [], articles: [] });
  if (path.includes('notifications') || path.includes('/chat/')) return reply({ unread: 0, items: [] });
  if (path === '/api/contents/21') return reply({ content, related: [] });
  if (path === '/api/contents/21/comments') {
    if (req.method() === 'GET') return reply({ items: comments, total: comments.length, allowComment: true });
    if (++replies === 1) return fail('评论发送失败');
    const item = { id: 12, content: req.postDataJSON().content, user, created_at: '2026-01-03' };
    comments.push(item);
    return reply(item);
  }
  if (path === '/api/upload') { await upload.promise; return reply({ url: '/brand/avatar-lin.png' }); }
  if (path === '/api/contents' && req.method() === 'POST') {
    if (++drafts === 1) return fail('存稿失败');
    return reply({ ...content, status: 'draft' });
  }
  if (path === '/api/interactions') {
    const body = req.postDataJSON();
    if (body.action === 'like') { likes++; await like.promise; return fail('点赞失败'); }
    return reply({ favorited: body.active, count: 2 });
  }
  if (req.method() !== 'GET') return route.abort();
  return route.continue();
});
const button = name => p.getByRole('button', { name, exact: true }).first();
const title = p.locator('input[placeholder*=请输入标题]');
const editor = p.locator('[contenteditable=true]').first();
const saved = p.getByText('本页已暂存', { exact: true });
const storage = () => p.evaluate(() => Object.keys(sessionStorage).filter(k => k.startsWith('isvrc-editor:')).length);
try {
  await p.goto('/publish/post');
  await p.locator('[aria-busy=true]').first().waitFor();
  assert.equal(await title.count(), 0);
  auth.resolve();
  await title.fill(content.title);
  await editor.fill(content.content);
  await saved.waitFor();
  assert.equal(await storage(), 1);
  await p.goto('/publish/post?board=other');
  await title.waitFor();
  assert.equal(await title.inputValue(), '');
  assert.equal(await storage(), 1);
  await p.goto('/publish/post');
  await button('恢复编辑').waitFor();
  await p.reload();
  await p.locator('[role=dialog] button:focus').waitFor();
  assert.equal(await p.locator('[role=dialog] button:focus').innerText(), '恢复编辑');
  await p.keyboard.press('Enter');
  assert.equal(await title.inputValue(), content.title);
  assert.equal(await editor.innerText(), content.content);
  const toolbar = p.getByRole('group', { name: '正文格式' });
  assert.ok(await toolbar.evaluate(el => el.scrollWidth > el.clientWidth && el.offsetHeight < 65));
  await toolbar.locator('[title="代码块"]').click();
  await p.getByRole('menu').waitFor();
  await p.keyboard.press('Escape');
  await p.locator('input[type=file][multiple]').last().setInputFiles('public/brand/avatar-lin.png');
  await p.locator('button:disabled').filter({ hasText: '保存草稿' }).waitFor();
  assert.ok(await button('发布').isDisabled());
  upload.resolve();
  await p.locator('.publish-editor img[src="/brand/avatar-lin.png"]').waitFor();
  assert.equal(await p.getByText('上传成功', { exact: true }).count(), 0);
  await button('保存草稿').click();
  await p.getByText('存稿失败', { exact: true }).waitFor();
  assert.equal(await title.inputValue(), content.title);
  await saved.waitFor();
  assert.equal(await storage(), 1);
  await button('保存草稿').click();
  await p.waitForURL('**/content');
  assert.equal(await storage(), 0);
  await p.goto('/publish/post');
  await title.fill('放弃这次修改');
  await saved.waitFor();
  await p.reload();
  await button('放弃暂存').click();
  assert.equal(await storage(), 0);
  assert.equal(await title.inputValue(), '');
  await p.goto('/detail/21');
  await button('回复').click();
  const area = p.locator('#comments textarea');
  assert.ok(await area.evaluate(el => el === document.activeElement));
  await area.fill('我也喜欢这种光线。');
  await button('发送').click();
  await p.getByText('评论发送失败', { exact: true }).waitFor();
  assert.equal(await area.inputValue(), '我也喜欢这种光线。');
  await button('取消回复').click();
  assert.equal(await area.inputValue(), '我也喜欢这种光线。');
  await button('回复').click();
  assert.ok(await p.evaluate(() => document.body.scrollWidth <= innerWidth));
  await button('发送').click();
  await p.locator('#comment-12:focus').waitFor();
  assert.equal(await area.inputValue(), '');
  await button('喜欢').click();
  assert.equal(await button('喜欢').getAttribute('aria-pressed'), 'true');
  await button('喜欢').click();
  await button('收藏').click();
  await p.locator('[aria-label=收藏][aria-pressed=true]').waitFor();
  like.resolve();
  await p.getByText('点赞失败', { exact: true }).waitFor();
  assert.equal(likes, 1);
  assert.equal(await button('喜欢').getAttribute('aria-pressed'), 'false');
  assert.equal(await button('收藏').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(errors, []);
  console.log('通过慢登录、刷新恢复与放弃、横滑工具、上传互斥、存稿失败与清理、回复与重试、互动防重及独立回滚');
} finally {
  auth.resolve(); like.resolve(); upload.resolve();
  await browser.close();
}
