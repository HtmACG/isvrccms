import assert from 'node:assert/strict';
import { withSite } from './lifecycle-fixture.mjs';

await withSite(async ({seed, editor, admin, writer}) => {
  const items = [];
  for (let i=0;i<11;i++) items.push(await seed('post','pending','写生日记 '+i));
  await seed('video','scheduled','等候发布的短片',{ scheduled_at:new Date(Date.now()+86400000) });
  await seed('article','draft','文章草稿');
  for (let i=0;i<11;i++) await seed('post','offline','回收稿 '+i,{deleted_at:new Date(Date.now()-i*90000)});
  const p = await editor.page();
  const errors = [];
  const queries = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('request', r => {
    if (r.url().includes('/api/admin/contents?')) queries.push(new URL(r.url()).searchParams);
    assert.ok(!r.url().includes('/api/admin/settings'), '审核员不读取站点设置');
  });
  await p.goto('/admin/#/audit/content');
  const row = title => p.locator('.el-table__row').filter({hasText:title}).first();
  await row(items[0].title).waitFor();
  const next = p.locator('.el-pagination .btn-next');
  const button = name => p.getByRole('button',{name,exact:true}).first();
  const search = p.getByPlaceholder('标题或作者');
  await search.fill('写生');
  await button('搜索').click();
  await p.waitForLoadState('networkidle');
  await p.route('**/api/admin/contents?*',route=>route.fulfill({status:503,json:{code:503,message:'请求失败'}}),{times:1});
  await next.click();
  await button('重新加载').click();
  await row('写生日记 10').waitFor();
  for (const q of queries.slice(-2)) {
    assert.equal(q.get('page'),'2');
    assert.equal(q.get('q'),'写生');
    assert.equal(q.get('status'),'pending');
  }
  await row('写生日记 10').getByRole('button',{name:'通过'}).click();
  const dialog = p.locator('.el-message-box:visible');
  await dialog.getByRole('button',{name:'通过',exact:true}).click();
  await row(items[0].title).waitFor();
  assert.equal(queries.at(-1).get('page'),'1');
  assert.equal(queries.at(-1).get('q'),'写生');
  await button('重置').click();
  await p.waitForLoadState('networkidle');
  await row('写生日记 0').getByRole('button',{name:'通过'}).click();
  assert.equal((await admin.call('/api/admin/contents/'+items[0].id,'PATCH',{status:'rejected',revision:1})).status,200);
  await dialog.getByRole('button',{name:'通过',exact:true}).click();
  await row('写生日记 0').waitFor({state:'hidden'});
  await p.locator('.table-search .el-select').first().click();
  await p.getByRole('option',{name:'已定时',exact:true}).click();
  await button('搜索').click();
  await row('等候发布的短片').waitFor();
  assert.equal(queries.at(-1).get('status'),'scheduled');
  await p.route('**/api/admin/contents?*',r=>r.fulfill({status:403,json:{code:403}}),{times:1});
  await button('搜索').click();
  await p.getByText('暂无查看权限',{exact:true}).waitFor();
  assert.equal(await row('等候发布的短片').count(),0);
  assert.equal(await button('重新加载').count(),0);
  await p.close();

  const recycle = await admin.page();
  await recycle.goto('/admin/#/content/recycle');
  await recycle.locator('.el-pagination .btn-next').click();
  const rows = recycle.locator('.el-table__row');
  await rows.filter({hasText:'回收稿 10'}).waitFor();
  await rows.first().getByRole('button',{name:'恢复'}).click();
  await recycle.locator('.el-message-box:visible').getByRole('button',{name:'确定'}).click();
  await rows.filter({hasText:'回收稿 0'}).waitFor();
  assert.equal(await rows.count(),10);
  assert.ok((await writer.call('/api/creator?status=draft')).data.contents.some(item=>item.title==='回收稿 10'));
  await recycle.close();
  assert.deepEqual(errors,[]);
  console.log('审核与回收站末页回退、取消旧状态、409 刷新、503 同页重试、403 清除旧记录、状态筛选通过');
});

// 旧响应、旧页面和并发审核不能覆盖较新的筛选或稿件。
await withSite(async ({seed, writer, admin, editor, sql}) => {
  for (let i=0; i<11; i++) await seed('post','pending','普通稿 '+i);
  const film = await seed('video','pending','海边短片');
  const work = await seed('work','pending','水彩画集');
  const p = await editor.page(390,844);
  await p.goto('/admin/#/audit/content');
  await p.locator('.el-table__row').first().waitFor();
  await p.locator('.btn-next').click();
  await p.getByText(film.title,{exact:true}).waitFor();
  let release, started;
  const hold = new Promise(resolve => {release=resolve;});
  const slow = new Promise(resolve => {started=resolve;});
  await p.route('**/api/admin/contents?*',async r=>{
    const args = new URL(r.request().url()).searchParams;
    assert.equal(args.get('page'),'1');
    if (args.get('type')==='video') {
      const res = await r.fetch();
      started();
      await hold;
      await r.fulfill({response:res});
    } else await r.continue();
  });
  await p.locator('.el-radio-button').filter({hasText:'视频'}).click();
  await Promise.race([slow, p.waitForTimeout(4500).then(()=>{throw Error('未发起视频查询');})]);
  await p.locator('.el-radio-button').filter({hasText:'图文'}).click();
  await p.getByText(work.title,{exact:true}).waitFor();
  release();
  await p.waitForLoadState('networkidle');
  assert.equal(await p.getByText(film.title,{exact:true}).count(),0);
  await p.getByText(work.title,{exact:true}).waitFor();
  await p.getByPlaceholder('标题或作者').fill('空列表测试');
  await p.getByPlaceholder('标题或作者').press('Enter');
  await p.getByText('暂无数据',{exact:true}).waitFor();
  await p.close();

  const draft = await seed('post','draft','另一页正在编辑的草稿');
  const author = await writer.page(390,844);
  await author.goto('/content?status=draft');
  await author.locator('.creator-row').filter({hasText:draft.title}).waitFor();
  const api = '/api/contents/'+draft.id;
  const title = '另一页已保存的新内容';
  assert.equal((await writer.call(api,'PATCH',{title,revision:1})).status,200);
  author.once('dialog',d=>d.accept());
  const [response] = await Promise.all([
    author.waitForResponse(r=>r.request().method()==='DELETE'),
    author.locator('.creator-row').filter({hasText:draft.title}).getByRole('button',{name:'删除'}).click(),
  ]);
  assert.equal(response.status(),409);
  await author.locator('.creator-row').filter({hasText:title}).waitFor();
  await author.close();
  assert.equal((await admin.call('/api/admin/contents/'+draft.id,'DELETE')).status,200);
  const stale = await admin.call('/api/admin/recycle','POST',{id:draft.id,revision:1,action:'restore'});
  assert.equal(stale.status,409);
  const [saved] = await sql('SELECT title,revision,deleted_at FROM contents WHERE id=?',[draft.id]);
  assert.ok(saved.deleted_at && saved.revision===3 && saved.title===title);
  console.log('第 2 页切换类型、乱序响应、搜索空态、两页编辑与过期恢复通过');
});
