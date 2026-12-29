// 仅在本机宝塔示例库验收。使用独立账号，退出时删除本次创建的数据。
import assert from 'node:assert/strict';
import { randomBytes, randomInt } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { networkInterfaces } from 'node:os';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import { chromium } from 'playwright-core';

export async function withProfile(run) {
  const { CMS_TEST_LOCAL, DB_HOST, DB_NAME, DB_USER, DB_PASSWORD, DB_PORT } = process.env;
  assert.equal(CMS_TEST_LOCAL, '1');
  assert.equal(DB_HOST, '127.0.0.1');
  assert.equal(DB_NAME, 'isvrcms');
  const { origin: baseURL, hostname } = new URL(process.env.SITE_URL);
  assert.ok(Object.values(networkInterfaces()).flat().some(x => x.address === hostname));
  const db = await mysql.createConnection({ host: DB_HOST, database: DB_NAME, user: DB_USER, password: DB_PASSWORD, port: Number(DB_PORT || 3306) });
  const query = async (sql, values) => (await db.query(sql, values))[0];
  const tag = 'qa' + randomBytes(5).toString('hex');
  const ids = [];
  let browser;
  try {
    const password = 'Q9!' + randomBytes(16).toString('hex');
    const hash = await bcrypt.hash(password, 10);
    for (const [i, name] of ['晴川', '提着画板去海边看一场日落的旅行者'].entries()) {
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

    const owner = ids[1];
    const [{ fur_id: furId }] = await query('SELECT fur_id FROM users WHERE id=?', [owner]);
    await query('UPDATE users SET bio=?, cover=? WHERE id=?', ['周末写生，平日画画。喜欢沿着河岸散步，记录风和水的颜色。', '/brand/demo/0.webp', owner]);
    await query("INSERT INTO follows(follower_id,target_type,target_id) VALUES (?,'user',?)", [uid, owner]);
    // 仅关注者可见。让最新 20 条全是文章，较早的帖子仍应可查。
    const scenes = ['山湖晨光', '沿岸小城', '林间小路', '雪峰与帆船', '雨后街角', '日落之前', '山谷列车', '海边的风'];
    const themes = ['从一张速写开始', '光影练习', '留白与构图', '水彩上色笔记', '线稿到成图', '明暗关系', '色彩与层次', '写生手记', '构图复盘'];
    const rows = Array.from({ length: 69 }, (_, i) => {
      const type = i === 0 ? 'video' : i < 23 ? 'post' : i < 45 ? 'work' : 'article';
      const cover = '/brand/demo/scenes/' + (i % 32) + '.webp';
      return [owner, type, tag + i, scenes[i % 8] + '｜' + themes[Math.floor(i / 8)],
        '从大色块开始，慢慢画出远处的轮廓。试了两种配色，哪一种更接近你记忆中的风景？',
        cover, type === 'video' ? '/brand/demo/scenes/0.mp4' : null, 'published', 'followers',
        new Date(Date.now() - (70 - i) * 3600000), i < 36 ? 1 : 0, i < 36 ? 1 : 0];
    });
    await query('INSERT INTO contents(user_id,type,slug,title,summary,cover,video_url,status,visibility,published_at,like_count,favorite_count) VALUES ?', [rows]);
    const contentIds = (await query('SELECT id FROM contents WHERE user_id=? ORDER BY id', [owner])).map(c => c.id);
    const saved = contentIds.slice(0, 36);
    await query('INSERT INTO favorites(user_id,content_id) VALUES ?', [saved.map(id => [uid, id])]);
    await query('INSERT INTO likes(user_id,target_type,target_id) VALUES ?', [saved.map(id => [uid, 'content', id])]);
    await query('INSERT INTO comments(user_id,content_id,content) VALUES ?', [saved.map((id, i) => [owner, id, '第 ' + (i + 1) + ' 次写生，感谢大家的建议。'])]);
    const pageFor = async (width, height) => {
      const page = await browser.newPage({ baseURL, storageState: await ctx.storageState(), viewport: { width, height },
        isMobile: width < 1024, hasTouch: width < 1024, reducedMotion: 'reduce', locale: 'zh-CN', timezoneId: 'Asia/Shanghai' });
      page.setDefaultTimeout(9000);
      await page.addInitScript(() => localStorage.setItem('isvrc_agreement_v1', '1'));
      return page;
    };
    const guest = await browser.newContext({ baseURL });
    await run({ pageFor, request: ctx.request, guest: guest.request, headers, query, uid, owner, furId, contentIds, saved });
  } finally {
    try {
      if (ids.length) {
        for (const table of ['notifications', 'comments', 'likes', 'favorites', 'view_history']) {
          await query('DELETE FROM ' + table + ' WHERE user_id IN (?)', [ids]);
        }
        await query('DELETE FROM follows WHERE follower_id IN (?)', [ids]);
        await query('DELETE FROM contents WHERE user_id IN (?) AND slug LIKE ?', [ids, tag + '%']);
        await query('DELETE FROM users WHERE id IN (?) AND username LIKE ?', [ids, tag + '%']);
      }
    } finally {
      await db.end();
      await browser?.close();
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await withProfile(async ({ pageFor, request, guest, query, uid, owner, furId, contentIds, saved }) => {
    const profile = '/api/users/' + furId;
    const mine = '/api/users/' + uid;
    const get = async (path, client = request) => {
      const response = await client.get(path);
      assert.equal(response.status(), 200, path);
      return (await response.json()).data;
    };
    const all = async (path, expected) => {
      const found = [];
      let cursor = '';
      do {
        const page = await get(path + (path.includes('?') ? '&' : '?') + 'limit=20&cursor=' + encodeURIComponent(cursor));
        assert.ok(page.items.length <= 20);
        found.push(...page.items.map(item => item.id));
        assert.ok(found.length <= expected.length);
        cursor = page.nextCursor;
      } while (cursor);
      assert.deepEqual(found, expected);
    };
    const stats = await get(profile + '?summary=1');
    assert.deepEqual(stats.counts, { posts: 23, works: 22, articles: 24, replies: 36, liked: 0, favorites: 0 });
    assert.equal(stats.user.stats.posts, 69);
    assert.equal(stats.contents, undefined);
    assert.equal((await get(profile + '?summary=1', guest)).user.stats.posts, 0);
    assert.deepEqual((await get(profile + '?tab=replies', guest)).items, []);
    const recent = await get(profile + '?recent=1');
    assert.equal(recent.articles.length, 20);
    assert.equal(recent.contents.length, 20);
    assert.ok(Array.isArray((await get(mine)).favorites));
    assert.ok(Array.isArray(await get('/api/me/list/favorites')));
    for (const key of ['favorites', 'liked']) {
      await all(mine + '?tab=' + key, [...saved].reverse());
      await all('/api/me/list/' + (key === 'liked' ? 'likes' : key), [...saved].reverse());
    }
    await query('INSERT INTO view_history(user_id,content_id,viewed_at) VALUES ?', [saved.map(id => [uid, id, '2026-01-01 12:00:00'])]);
    await all('/api/me/list/history', [...saved].reverse());
    await all(profile + '?tab=posts', contentIds.slice(0, 23).reverse());
    await all(profile + '?tab=works', contentIds.slice(23, 45).reverse());
    await all(profile + '?tab=articles', contentIds.slice(45).reverse());
    const replies = await query('SELECT id FROM comments WHERE user_id=? ORDER BY created_at DESC,id DESC', [owner]);
    await all(profile + '?tab=replies', replies.map(r => r.id));
    for (const suffix of ['tab=unknown', 'tab=posts&limit=51', 'tab=articles&cursor=bad']) {
      assert.equal((await request.get(profile + '?' + suffix)).status(), 400);
    }
    assert.equal((await guest.get('/api/me/list/favorites?limit=20')).status(), 401);
    console.log('分类数量、混排、逐页顺序、旧接口及异常参数通过');

    const fail = route => route.fulfill({ status: 503, json: { message: '测试故障' } });
    const page = await pageFor(390, 844);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/api/users/' + furId + '?summary=1', fail, { times: 1 });
    await page.goto('/furid/' + furId);
    await page.getByText('重新加载', { exact: true }).click();
    await page.locator('.post-card').first().waitFor();
    assert.equal(await page.locator('.post-card').count(), 20);
    await page.route('**/api/users/' + furId + '?tab=posts*', fail, { times: 1 });
    await page.getByText('加载更多', { exact: true }).click();
    await page.getByText('加载失败，点击重试').waitFor();
    assert.equal(await page.locator('.post-card').count(), 20);
    await page.getByText('加载失败，点击重试').click();
    await page.locator('.post-card').nth(22).waitFor({ state: 'attached' });
    assert.ok(await page.locator('.post-card a[href^="/video/"]').count() > 0);
    for (const [name, selector, count] of [[/图文/, 'main a[href^="/work/"]', 22], [/文章/, 'main article', 24]]) {
      await page.getByRole('tab', { name }).click();
      await page.getByText('加载更多', { exact: true }).click();
      await page.locator(selector).nth(count - 1).waitFor({ state: 'attached' });
      assert.equal(await page.locator(selector).count(), count);
    }
    await page.getByRole('tab', { name: /回复/ }).click();
    await page.getByText('加载更多', { exact: true }).click();
    await page.getByText('第 1 次写生，感谢大家的建议。', { exact: true }).waitFor({ state: 'attached' });
    assert.equal(await page.locator('main a[href^="/work/"]').count(), 13);
    await page.getByRole('tab', { name: /喜欢/ }).click();
    await page.getByText('暂无喜欢').waitFor();
    await page.goto('/furid/no-user-' + furId);
    await page.getByText('用户不存在').waitFor();
    for (const type of ['favorites', 'likes']) {
      await page.route('**/api/me/list/' + type + '*', fail, { times: 1 });
      await page.goto('/mine/list/' + type);
      await page.getByText('重新加载', { exact: true }).click();
      await page.locator('.post-card').first().waitFor();
      assert.equal(await page.locator('.post-card').count(), 20);
      await page.getByText('加载更多', { exact: true }).click();
      await page.locator('.post-card').nth(35).waitFor({ state: 'attached' });
      const button = page.locator('.post-card').first().getByRole('button', { name: type === 'likes' ? '喜欢' : '收藏', exact: true });
      assert.equal(await button.getAttribute('aria-pressed'), 'true');
      await button.click();
      await page.waitForFunction(() => document.querySelectorAll('.post-card').length === 35);
      assert.equal((await get(mine + '?summary=1')).counts[type === 'likes' ? 'liked' : 'favorites'], 35);
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log('首屏重试、续页重试、回复跳转、空态和取消收藏/喜欢通过');

    for (const width of [320, 390, 820, 1366]) {
      const p = await pageFor(width, width === 320 ? 640 : 900);
      for (const path of ['/furid/' + furId, '/mine/list/favorites']) {
        await p.goto(path);
        await p.locator('.post-card').first().waitFor();
        assert.ok(await p.evaluate(() => {
          const bar = document.querySelector('main .tab-row');
          return document.documentElement.scrollWidth <= innerWidth && bar.scrollWidth <= bar.clientWidth + 1 &&
            [...bar.children].every(t => t.clientHeight >= 44 || innerWidth >= 768);
        }), path + ' ' + width);
      }
      await p.close();
    }
    await query("UPDATE contents SET visibility='private' WHERE id=?", [saved[0]]);
    await query("UPDATE contents SET status='draft' WHERE id=?", [saved[1]]);
    await query('UPDATE contents SET deleted_at=NOW() WHERE id=?', [saved[2]]);
    const visible = await get(profile + '?summary=1');
    assert.equal(visible.counts.replies, 33);
    assert.equal(visible.counts.posts, 20);
    assert.equal((await get(mine + '?summary=1')).counts.favorites, 32);
    await all('/api/me/list/history', saved.slice(3).reverse());
    await query('UPDATE users SET hide_status=1 WHERE id=?', [owner]);
    assert.equal((await get(profile + '?summary=1')).user.stats.posts, 0);
    assert.deepEqual((await get(profile + '?tab=works')).items, []);
    await query('UPDATE users SET hide_likes=1,hide_favorites=1 WHERE id=?', [uid]);
    const hidden = await get(mine, guest);
    assert.equal(hidden.liked, null);
    assert.equal(hidden.favorites, null);
    assert.equal(hidden.counts.favorites, null);
    assert.equal((await get(mine + '?summary=1')).counts.favorites, 32);
    await query("DELETE FROM follows WHERE follower_id=? AND target_type='user' AND target_id=?", [uid, owner]);
    assert.equal((await get(mine + '?summary=1')).counts.favorites, 0);
    assert.deepEqual((await get('/api/me/list/likes?limit=20')).items, []);
    assert.equal((await get(profile + '?summary=1')).counts.replies, 0);
    console.log('四档视口、隐藏开关、关注关系和可见数量通过');
  });
}
