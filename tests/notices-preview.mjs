// 仅在本机宝塔示例库验收。使用独立账号，退出时删除本次创建的数据。
import assert from 'node:assert/strict';
import { randomBytes, randomInt } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { networkInterfaces } from 'node:os';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { chromium } from 'playwright-core';

export async function withNotices(run) {
  const { CMS_TEST_LOCAL, DB_HOST, DB_NAME, DB_USER, DB_PASSWORD, DB_PORT } = process.env;
  assert.equal(CMS_TEST_LOCAL, '1');
  assert.equal(DB_HOST, '127.0.0.1');
  assert.match(DB_NAME, /^cmsqa[a-z0-9]{6}$/);
  assert.equal(DB_USER, DB_NAME);
  const { origin: baseURL, hostname } = new URL(process.env.SITE_URL);
  assert.equal(baseURL, 'http://127.0.0.1:14327');
  assert.ok(Object.values(networkInterfaces()).flat().some(x => x.address === hostname));
  const db = await mysql.createConnection({ host: DB_HOST, database: DB_NAME, user: DB_USER, password: DB_PASSWORD, port: Number(DB_PORT || 3306) });
  const query = async (sql, values) => (await db.query(sql, values))[0];
  const tag = 'qa' + randomBytes(5).toString('hex');
  const ids = [];
  let browser;
  try {
    const password = 'Q9!' + randomBytes(16).toString('hex');
    const hash = await bcrypt.hash(password, 10);
    for (const [i, name] of ['浅夏', '提着画板去海边看一场日落的旅行者', '木棉', '远山来信'].entries()) {
      const row = await query('INSERT INTO users(fur_id,username,nickname,email,password,avatar) VALUES (?,?,?,?,?,?)',
        [randomInt(10000000, 99999999), tag + i, name, tag + i + '@example.invalid', hash, '/brand/avatar-' + ['default','lin','gu','shen'][i] + '.png']);
      ids.push(row.insertId);
    }
    const uid = ids[0];
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
    const ctx = await browser.newContext({ baseURL });
    const { token } = await (await ctx.request.get('/api/auth/csrf')).json();
    const headers = { origin: baseURL, 'x-csrf-token': token };
    const login = await ctx.request.post('/api/auth/login', { headers, data: { username: tag + '0', password } });
    assert.equal(login.status(), 200, login.ok() ? "" : (await login.json()).message);
    await query('DELETE FROM notifications WHERE user_id=?', [uid]);
    const device = '平板电脑 · Safari';
    const detail = JSON.stringify({ device, method: '邮箱验证码', region: '浙江省 · 杭州市', ip: '192.0.2.56', time: '2026-12-18 09:30' });
    const rows = [];
    const text = ['云层的明暗过渡很自然，想请教一下远山和湖面倒影的上色顺序。','下次写生活动也想一起参加，清晨的湖面真漂亮。','这组色彩比上次更柔和，喜欢第三张的光影。','整理了一份冬日速写的参考资料，期待你的新作品。'];
    for (let i = 124; i >= 0; i--) {
      const cat = i === 124 ? 'login' : i === 123 ? 'mention' : ['comment','reply','system','comment','favorite','reply'][i % 6];
      const system = cat === 'system';
      rows.push([uid, system || cat === 'login' ? null : ids[1 + i % 3], cat,
        system ? '投稿审核通过' : cat === 'login' ? '登录操作通知' : null,
        cat === 'login' ? detail : system ? '你的作品《湖畔的晨光》已发布。' : text[i % 4],
        i % 4 === 1 ? 1 : 0, new Date(Date.now() - (5 + i * 120) * 60000)]);
    }
    const { insertId: oldest } = await query('INSERT INTO notifications(user_id,actor_id,category,title,content,is_read,created_at) VALUES ?', [rows]);
    const other = await query("INSERT INTO notifications(user_id,category,content) VALUES (?,'login',?)", [ids[1], detail]);
    const pageFor = async (width, height) => {
      const page = await browser.newPage({ baseURL, storageState: await ctx.storageState(), viewport: { width, height },
        isMobile: width < 1024, hasTouch: width < 1024, reducedMotion: 'reduce', locale: 'zh-CN', timezoneId: 'Asia/Shanghai' });
      page.setDefaultTimeout(9000);
      await page.addInitScript(() => localStorage.setItem('isvrc_agreement_v1', '1'));
      return page;
    };
    await run({ pageFor, request: ctx.request, headers, oldest, device, other: other.insertId, query, uid });
  } finally {
    await browser?.close();
    try {
      if (ids.length) {
        await query('DELETE FROM notifications WHERE user_id IN (?)', [ids]);
        await query('DELETE FROM users WHERE id IN (?) AND username LIKE ?', [ids, tag + '%']);
      }
    } finally { await db.end(); }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await withNotices(async ({ pageFor, request, headers, oldest, other, query, uid, device }) => {
    const get = async path => {
      const res = await request.get('/api/notifications' + path);
      assert.equal(res.status(), 200);
      return (await res.json()).data;
    };
    const counts = await get('?summary=1');
    assert.equal(counts.unread, 94);
    assert.equal(counts.byCategory.mention, 1);
    assert.equal(counts.items, undefined);
    assert.ok((await get('/' + oldest)).content.includes(device));
    for (const id of [other, oldest + 1]) {
      assert.equal((await request.get('/api/notifications/' + id)).status(), 404);
    }
    assert.equal((await request.get('/api/notifications?before=invalid')).status(), 400);
    assert.equal((await request.post('/api/notifications/read', { headers, data: { id: 0 } })).status(), 400);
    assert.equal((await get('?unread=1&limit=100')).items.length, 94);
    const page = await pageFor(1366, 900);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/chat?tab=notice');
    const items = page.locator('.notice-view .notice-item');
    const cat = label => page.locator('.cat-item').filter({ hasText: label });
    const badge = label => cat(label).locator('.cat-badge');
    await items.first().waitFor();
    assert.equal(await badge('全部通知').innerText(), '94');
    assert.equal(await badge('@我的').innerText(), '1');
    assert.equal(await items.count(), 50);
    const end = () => page.locator('.notice-view .notice-list').evaluate(el => { el.scrollTop = el.scrollHeight; });
    const fail = route => route.fulfill({ status: 503, json: { message: '测试故障' } });
    await page.route('**/api/notifications?*before=*', fail, { times: 1 });
    await end();
    await page.locator('.notice-retry').waitFor();
    assert.equal(await items.count(), 50);
    await page.locator('.notice-retry').click();
    await items.nth(99).waitFor({ state: 'attached' });
    await end();
    await items.nth(124).waitFor({ state: 'attached' });
    await end();
    await items.last().click();
    await page.locator('.chat-main > .notice-list').getByText(device).waitFor();
    await page.locator('.chat-main > .notice-header button').click();
    assert.ok(await page.locator('.notice-view .notice-list').evaluate(el => el.scrollTop > 1000));
    console.log('历史翻页、失败续载、登录详情和返回位置通过');

    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route('**/api/notifications?*categories=like*', async route => {
      const response = await route.fetch();
      await gate;
      await route.fulfill({ response }).catch(() => {});
    }, { times: 1 });
    const sent = page.waitForRequest(r => r.url().includes('categories=like'));
    await cat('互动消息').click();
    await sent;
    await cat('@我的').click();
    await items.first().waitFor();
    release();
    await page.waitForLoadState('networkidle');
    assert.equal(await items.count(), 1);
    assert.match(await items.first().innerText(), /提到了你/);
    await page.route('**/api/notifications/read', fail, { times: 1 });
    await items.first().click();
    await page.getByText('标记已读失败').waitFor();
    assert.equal(await badge('@我的').innerText(), '1');
    assert.equal(await page.locator('.notice-item.unread').count(), 1);
    await items.first().press('Enter');
    await badge('@我的').waitFor({ state: 'detached' });
    assert.equal(await page.locator('.notice-item.unread').count(), 0);
    await cat('系统通知').click();
    await items.first().waitFor();
    await page.locator('.notice-view .read-all-btn').click();
    await badge('系统通知').waitFor({ state: 'detached' });
    assert.equal((await get('?summary=1')).unread, 71);
    await cat('公告').click();
    await page.getByText('暂无通知', { exact: true }).waitFor();
    await cat('全部通知').click();
    await items.first().waitFor();
    await items.first().locator('.n-more').click();
    await page.getByRole('menuitem', { name: '删除' }).click();
    await page.waitForFunction(() => document.querySelectorAll('.notice-item').length === 49);
    assert.equal((await get('?summary=1')).unread, 70);
    const trigger = page.locator('header button[aria-label="消息"]').first();
    await trigger.hover();
    await page.getByRole('button', { name: '@我', exact: true }).click();
    await page.getByText('提到了你', { exact: true }).click();
    const dialog = page.locator('.chat-dialog-host');
    await dialog.locator('.notice-item').first().waitFor();
    assert.equal(await dialog.locator('.notice-item').count(), 1);
    assert.match(await dialog.locator('.notice-title').innerText(), /@我的/);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
    console.log('快速切换、单条失败恢复、分类已读、空列表和删除通过');

    for (const width of [320, 390, 820]) {
      const p = await pageFor(width, width === 320 ? 640 : 844);
      await p.goto('/chat?tab=notice');
      await p.locator('.notice-item').first().waitFor();
      assert.ok(await p.evaluate(() => {
        const list = document.querySelector('.notice-list');
        const menu = list.querySelector('.n-more').getBoundingClientRect();
        const title = document.querySelector('.notice-title').getBoundingClientRect();
        const header = document.querySelector('.notice-header').getBoundingClientRect();
        return menu.width >= 44 && menu.height >= 44 && list.scrollWidth <= list.clientWidth &&
          document.documentElement.scrollWidth <= innerWidth && Math.abs(title.top + title.height / 2 - header.top - header.height / 2) <= 1;
      }), '通知排版 ' + width);
      await p.goto('/settings/login-notice/' + oldest);
      await p.getByText(device).waitFor();
      await p.goto('/settings/login-notice/' + other);
      await p.getByText('通知不可用').waitFor();
      await p.close();
    }
    // 一批记录同秒生成，翻页期间删除边界记录。
    await query('UPDATE notifications SET created_at=NOW() WHERE user_id=?', [uid]);
    const ordered = (await query('SELECT id FROM notifications WHERE user_id=? ORDER BY id DESC', [uid])).map(row => row.id);
    const first = await get('?limit=50');
    await request.delete('/api/notifications/' + first.items.at(-1).id, { headers });
    const rest = await get('?limit=100&before=' + encodeURIComponent(first.next));
    assert.equal(rest.next, null);
    assert.deepEqual([...first.items, ...rest.items].map(n => n.id), ordered);
    console.log('触控尺寸、旧链接、账号隔离和同秒分页通过');
  });
}
