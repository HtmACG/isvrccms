// 仅使用宝塔本机示例库及 withProfile 创建的临时作者。
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { withProfile } from './profile-preview.mjs';

export const withCreator = run => withProfile(async context => {
  const { query, uid } = context;
  const [{ username }] = await query('SELECT username FROM users WHERE id=?', [uid]);
  await query("UPDATE users SET role='creator' WHERE id=?", [uid]);
  const titles = [
    '海风吹过老码头，怎样在清晨的逆光里画出层次分明的船帆和远处的山？',
    '把一座小镇的晴雨画在同一页', '从线稿到上色，一幅山湖写生的全过程', '请教大家，怎么留出水面的高光？',
    '画具清单', '旅途中的色卡', '雨天的水彩课', '薄雾里的小木船', '秋日的田野', '窗台上的绿植', '一朵花的四季', '傍晚的车站',
    '上周的写生小聚，哪一幅最接近你记忆中的海边？', '山谷里的午后', '沿着海岸线慢慢走', '山城夜景', '春日写生'
  ];
  const types = ['article', 'work', 'video', 'post'];
  const rows = titles.map((title, i) => {
    const type = types[i % 4];
    const cover = i % 4 === 0 ? null : '/brand/demo/scenes/' + i + '.webp';
    const status = i < 12 ? 'draft' : ['published','pending','rejected','scheduled','offline'][i - 12];
    const when = new Date(Date.now() - (1 + (i < 12 ? i + 5 : i - 12)) * 3600000);
    return [uid, type, username + '-creator-' + i, title, '晨光落在白帆上，我先铺了一层淡淡的蓝色，再沿着水面画出倒影。',
      '把海边的光影和这次调色的经验记下来。', cover, JSON.stringify(type === 'work' ? [cover] : []),
      type === 'video' ? '/brand/demo/scenes/0.mp4' : null, status, 'followers', when, when,
      status === 'scheduled' ? new Date(Date.now() + 86400000) : null, status === 'rejected' ? '请补充作品来源和拍摄地点后重新提交。' : null];
  });
  const fields = 'user_id,type,slug,title,content,summary,cover,images,video_url,status,visibility,created_at,updated_at,scheduled_at,review_reason';
  await query('INSERT INTO contents(' + fields + ') VALUES ?', [rows]);
  const drafts = await query("SELECT id,type,title FROM contents WHERE user_id=? AND status='draft' ORDER BY updated_at DESC,id DESC", [uid]);
  let serial = 0;
  const addLast = async () => {
    const last = [...rows[11]];
    last[2] += '-last-' + ++serial;
    last[3] = '海边写生备忘录';
    last[11] = last[12] = new Date(Date.now() - 36 * 3600000);
    const result = await query('INSERT INTO contents(' + fields + ') VALUES ?', [[last]]);
    return result.insertId;
  };
  await run({ ...context, drafts, addLast });
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await withCreator(async ({ pageFor, drafts, addLast, query, uid, guest }) => {
    const last = await addLast();
    const page = await pageFor(390, 844);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(15000);
    const links = page.locator('.draft-row');
    const rows = page.locator('.creator-row');
    const tab = page.getByRole('tab', { name: /草稿箱/ });
    const title = page.getByPlaceholder('请输入标题（必填）');
    const paths = { article: '/article-publish', work: '/work-publish', video: '/publish/video', post: '/publish/post' };
    const fail = route => route.fulfill({ status: 503, json: { code: 503, message: '模拟故障' } });
    const base = '/mine/list/drafts';
    const records = () => query('SELECT id,updated_at,view_count FROM contents WHERE user_id=? AND status="draft" ORDER BY id', [uid]);
    const initial = await records();
    for (const draft of drafts.slice(0, 4)) {
      await page.goto(base);
      await links.nth(12).waitFor();
      assert.equal(await page.locator('.post-card, .draft-row button').count(), 0);
      await links.filter({ hasText: draft.title }).click();
      await page.getByRole('heading', { name: '编辑内容' }).waitFor();
      assert.equal(new URL(page.url()).pathname, paths[draft.type]);
      assert.equal(new URL(page.url()).searchParams.get('id'), String(draft.id));
      assert.equal(await title.inputValue(), draft.title);
      if (draft.type !== 'work') assert.match(await page.locator('[contenteditable=true]').first().innerText(), /晨光落在白帆上/);
    }
    assert.equal((await guest.get('/api/contents/' + drafts[0].id)).status(), 404);
    console.log('四种原稿按编号进入编辑器，访客不能读取草稿');
    const opened = await records();
    const history = await query('SELECT content_id FROM view_history WHERE user_id=?', [uid]);
    const updated = '白帆与海风，补画清晨的倒影';
    await title.fill(updated);
    const save = page.waitForResponse(r => r.request().method() === 'PATCH' && r.url().endsWith('/contents/' + drafts[3].id));
    await page.getByRole('button', { name: '保存草稿' }).click();
    assert.ok((await save).ok());
    await page.waitForURL('**/content');
    await rows.first().waitFor();
    const saved = await query('SELECT title,revision,status FROM contents WHERE id=?', [drafts[3].id]);
    assert.deepEqual(saved, [{ title: updated, revision: 2, status: 'draft' }]);
    assert.equal((await records()).length, 13);
    console.log('续写保存更新原记录，仍为草稿');
    await page.route('**/api/creator?*', fail, { times: 1 });
    await page.reload();
    const retry = page.getByText('重新加载', { exact: true });
    await retry.waitFor();
    assert.equal(await page.getByText(/暂无内容|暂无评论|暂无平台通知/).count(), 0);
    await retry.click();
    await rows.nth(11).waitFor();
    for (const width of [320, 360, 390, 430, 768, 820, 1024, 1366]) {
      await page.setViewportSize({ width, height: 860 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
        Array.from(document.querySelectorAll('.creator-row')).every(row => {
          const actions = Array.from(row.querySelectorAll('[aria-label="编辑"],[aria-label="删除"]'));
          const bounds = row.getBoundingClientRect();
          const link = row.querySelector('a').getBoundingClientRect();
          if (Math.abs(link.left - bounds.left) > 1 || (innerWidth < 768 && link.width < bounds.width - 1)) return false;
          if (Math.abs(actions.at(-1).getBoundingClientRect().right - bounds.right) > 1) return false;
          return row.scrollWidth <= row.clientWidth + 1 && actions.every(a => {
            const b = a.getBoundingClientRect();
            return b.right <= innerWidth && b.width >= 44 && b.height >= (innerWidth < 1024 ? 44 : 28);
          });
        })), '稿件行或触控异常 ' + width);
    }
    console.log('首次请求失败、重试和八档布局通过');
    await page.setViewportSize({ width: 320, height: 640 });
    await tab.click();
    // “全部稿件”中也有同名草稿，先等筛选真正切换再核对首行。
    await page.getByRole('tab', { name: /草稿箱/, selected: true }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('status'), 'draft');
    await rows.filter({ hasText: drafts[0].title }).waitFor();
    const first = rows.first();
    assert.equal(await first.locator('a').first().getAttribute('href'), await first.locator('[aria-label="编辑"]').getAttribute('href'));
    await page.getByRole('button', { name: '下一页' }).click();
    await rows.filter({ hasText: '海边写生备忘录' }).waitFor();
    assert.equal(await rows.count(), 1);
    const remove = first.getByRole('button', { name: '删除' });
    page.once('dialog', dialog => dialog.dismiss());
    await remove.click();
    assert.equal((await records()).length, 13);
    page.on('dialog', dialog => dialog.accept());
    await page.route('**/api/contents/' + last, fail, { times: 1 });
    await remove.click();
    await page.getByText('模拟故障', { exact: true }).waitFor();
    assert.equal(await rows.count(), 1);
    await remove.click();
    await rows.nth(11).waitFor();
    assert.equal(await tab.getAttribute('aria-selected'), 'true');
    assert.equal(await page.getByRole('navigation', { name: '分页' }).count(), 0);
    assert.equal((await records()).length, 12);
    await page.goto(base);
    await links.nth(11).waitFor();
    assert.match(await links.first().textContent(), /补画清晨的倒影/);
    assert.equal(await links.count(), 12);
    assert.deepEqual(errors, []);
    console.log('取消、删除失败、末页回退、筛选及草稿列表同步通过');
    assert.deepEqual(opened, initial);
    assert.deepEqual(history, []);
    console.log('打开草稿不修改浏览量、更新时间和浏览历史');
  });
}
