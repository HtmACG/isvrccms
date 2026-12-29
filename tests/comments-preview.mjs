// 复用本机宝塔示例站隔离账号，退出时由 withProfile 清理。
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { withProfile } from './profile-preview.mjs';

export const withComments = run => withProfile(async context => {
  const { contentIds, uid, owner, query } = context;
  const id = contentIds[22], work = contentIds[35];
  await query('DELETE FROM comments WHERE content_id IN (?)', [[id,work]]);
  await query("UPDATE comments SET created_at=DATE_SUB(CURDATE(),INTERVAL 1 DAY) WHERE user_id=?", [owner]);
  const insert = async (content, parent = null, author = uid, score = 0, post = id) => {
    const row = await query(
      "INSERT INTO comments(content_id,user_id,content,parent_id,reply_to_id,is_author,like_count,ip_location,created_at) VALUES (?,?,?,?,?,?,?,?,DATE_SUB(CURDATE(),INTERVAL 30 MINUTE))",
      [post, author, content, parent, parent ? (author === owner ? uid : owner) : null, Number(author === owner), score, '广东 深圳']);
    return row.insertId;
  };
  const roots = [];
  const scene = ['山脚的树林', '远处的灯塔', '正午的云层', '水面的倒影', '岸边的芦苇','逆光的帆船','天空的留白','桥下的阴影','沿岸的屋顶'];
  const topics = ['画得很透，想试试这样的配色。','用了几层水彩？','是先铺底色还是先画线稿？','和远景的冷色很搭。','让我想起了上次旅行。'];
  for (let i = 0; i < 45; ++i) {
    roots.push(await insert(scene[i % 9] + topics[Math.floor(i / 9)], null, uid, i === 0 ? 9 : 0));
  }
  const reply = await insert('先画了一层浅蓝，趁湿把远处的树影带出来。', roots[0], owner, 7);
  const deep = await insert('学到了，下次也试试湿画法，树影边缘会更自然。', reply, uid, 4);
  await insert('记得留一块干燥的纸面，边缘会更清晰。', deep, owner);
  for (const text of scene) await insert(text + '的颜色是怎么调的？', roots[0], uid);
  const anchor = await insert('我用群青加了一点赭石，等纸干透后再叠一层。', roots[41], owner);
  await insert('光线正好，湖面像一面镜子。', null, owner, 0, work);
  await query('UPDATE contents c SET comment_count=(SELECT COUNT(*) FROM comments WHERE content_id=c.id) WHERE id IN (?)', [[id,work]]);
  await run({ ...context, id, work, roots, reply, deep, anchor });
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await withComments(async ({ id, roots, reply, deep, anchor, uid, owner, request, guest, pageFor, query, furId, work }) => {
    const path = '/api/contents/' + id + '/comments';
    const get = async (args = {}) => {
      const res = await request.get(path, { params: args });
      assert.equal(res.status(), 200);
      return (await res.json()).data;
    };
    const all = async args => {
      let cursor = '';
      const items = [];
      do {
        const page = await get({ ...args, cursor });
        assert.ok(page.items.length <= (args.limit || 20));
        items.push(...page.items);
        assert.equal(new Set(items.map(c => c.id)).size, items.length);
        cursor = page.nextCursor;
      } while (cursor);
      return items.map(c => c.id);
    };
    const hot = { sort: 'hot' };
    assert.equal((await guest.get(path)).status(), 404);
    for (const args of [{ limit: 0 }, { limit: 51 }, { cursor: 'broken' }, { parent: -3 }, { target: 'abc' }]) {
      assert.equal((await request.get(path, { params: args })).status(), 400);
    }
    assert.equal((await get()).total, 58);
    assert.deepEqual(await all(hot), roots);
    assert.deepEqual(await all({ sort: 'new', limit: 7 }), [...roots].reverse());
    assert.deepEqual(await all({ ...hot, limit: 1, target: anchor }), [roots[41], ...roots.filter(x => x !== roots[41])]);
    const first = await get({ ...hot, target: anchor });
    assert.equal(first.items[0].replies[0].id, anchor);
    assert.equal(first.items[0].replies[0].user.id, owner);
    console.log('按热度及时间同秒翻页、首条定位、权限和异常参数通过');

    const page = await pageFor(390, 844);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('/furid/' + furId);
    await page.getByRole('tab', { name: /回复/ }).click();
    await page.locator('main a').filter({ hasText: '我用群青加了' }).click();
    await page.locator('#comment-' + anchor + ':focus').waitFor();
    await page.waitForLoadState('networkidle');
    const box = await page.locator('#comment-' + anchor).boundingBox();
    assert.ok(box.y > 42 && box.y + box.height < 790);
    const section = page.locator('#comments');
    await section.getByRole('button', { name: '按时间' }).click();
    await page.locator('#comment-' + roots[44]).waitFor();
    await page.route('**/comments?*cursor=*', r => r.fulfill({ status: 503, json: { message: '测试故障' } }), { times: 1 });
    const more = section.getByText('加载更多', { exact: true });
    await more.click();
    const retry = section.getByText('加载失败，点击重试', { exact: true });
    await retry.waitFor();
    assert.equal(await section.locator('[id^="comment-"]').count(), 21);
    await retry.click();
    await page.locator('#comment-' + roots[5]).waitFor();
    await more.click();
    await page.locator('#comment-' + deep).waitFor();
    assert.equal(await section.locator('[id^="comment-"]').count(), 58);
    assert.equal(await more.count(), 0);
    console.log('个人主页直达跨页回复、排序切换、续页失败重试通过');
    for (const [width, height] of [[320, 640], [390, 844], [820, 1050]]) {
      await page.setViewportSize({ width, height });
      const fits = await page.locator('#comment-' + deep + ' .comment-meta').first().evaluate(el => {
        const buttons = [...el.querySelectorAll('button')].map(b => b.getBoundingClientRect());
        return document.documentElement.scrollWidth <= innerWidth && el.scrollWidth <= el.clientWidth &&
          buttons.length === 2 && buttons.every(b => b.width >= 44 && b.height >= 44 && b.right <= innerWidth) &&
          buttons[0].right <= buttons[1].left;
      });
      assert.ok(fits, '多级回复排版与触控范围 ' + width);
    }
    console.log('小屏、手机和平板无横向溢出，赞和回复触控区域通过');

    await page.goto('/mine/list/favorites');
    const card = page.locator('main .post-card').first();
    await card.locator('h2').waitFor();
    await page.setViewportSize({ width: 1366, height: 900 });
    await card.locator('a[data-inplace="1"] h2').click();
    await section.locator('textarea').fill('一起再画一张吧。');
    await page.route('**/comments?*target=*', r => r.fulfill({ status: 503, json: { message: '测试故障' } }), { times: 1 });
    await section.getByRole('button', { name: '发送' }).click();
    const retrySent = section.getByText('评论加载失败，点击重试');
    await retrySent.waitFor();
    assert.equal(await section.locator('h2 span').innerText(), '2');
    assert.equal(await page.locator('button[aria-label="评论"]').last().innerText(), '2');
    await retrySent.click();
    await page.locator('#comments [id^="comment-"]:focus').waitFor();
    assert.equal(await section.locator('h2 span').innerText(), '2');
    assert.equal(await page.locator('button[aria-label="评论"]').last().innerText(), '2');
    await page.keyboard.press('Escape');
    await section.waitFor({ state: 'detached' });
    assert.equal(await card.locator('a[aria-label="评论"]').innerText(), '2');
    await page.goto('/work/' + work);
    await page.locator('#comments h2 span').getByText('2', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log('发送成功后刷新失败、重试定位、图文弹窗、收藏卡片和详情计数通过');

    const many = Array.from({ length: 85 }, (_, i) => [id, uid, roots[0], '调色练习 ' + i]);
    await query('INSERT INTO comments(content_id,user_id,parent_id,content) VALUES ?', [many]);
    const heavy = await get(hot);
    const thread = heavy.items[0];
    assert.ok(thread.replies.length <= 40 && thread.replyCursor);
    const ids = await all({ ...hot, parent: roots[0] });
    assert.equal(ids.length, 95);
    const tail = await get({ ...hot, target: ids.at(-1) });
    assert.equal(tail.items[0].replies[0].id, ids.at(-1));
    await page.goto('/detail/' + id);
    const expand = section.getByText('查看更多回复', { exact: true }).last();
    for (let i = 0; i < 3; ++i) {
      const before = await section.locator('[id^="comment-"]').count();
      await expand.click();
      await page.waitForFunction(n => document.querySelectorAll('#comments [id^="comment-"]').length > n, before);
    }
    await page.locator('#comment-' + ids.at(-1)).waitFor();
    await expand.click();
    await page.locator('#comment-' + deep).waitFor();
    assert.equal(await page.locator('#comment-' + roots[0] + ' [id^="comment-"]').count(), 97);
    await query("UPDATE comments SET status='hidden' WHERE id=?", [reply]);
    const visible = await all(hot);
    assert.ok(visible.includes(deep) && !visible.includes(reply));
    assert.deepEqual(errors, []);
    console.log('大讨论分批展开、定位末条、隐藏父评论后可见子回复通过');
  });
}
