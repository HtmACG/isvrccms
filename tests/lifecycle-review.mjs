// 仅通过宝塔隔离项目执行，环境校验见 lifecycle-fixture.mjs。
import assert from 'node:assert/strict';
import { withSite } from './lifecycle-fixture.mjs';

await withSite(async ({ sql, writer, other, editor, guest, admin, prefix, seed }) => {
  const keys = ['post_audit', 'article_audit', 'video_audit'];
  const prev = await sql('SELECT skey,svalue FROM settings WHERE skey IN (?)', [keys]);
  const profile = (await editor.call('/api/admin/profile')).data;
  assert.deepEqual(profile.contentActions, ['review']);
  try {
    for (const k of keys) await sql("INSERT INTO settings(skey,svalue) VALUES (?,'1') ON DUPLICATE KEY UPDATE svalue='1'", [k]);
    for (const type of ['post','article','work','video']) {
      const title = prefix + ' ' + type;
      const body = { type, title, content: '第一次投稿', status: 'draft',
        images: type === 'work' ? ['/brand/demo/scenes/1.webp'] : [],
        videoUrl: type === 'video' ? '/brand/demo/scenes/0.mp4' : null };
      const draft = await writer.call('/api/contents','POST',body);
      assert.equal(draft.status,201,draft.text.slice(0,160));
      const { id, slug, revision } = draft.data;
      const path = '/api/contents/' + id;
      const read = '/api/contents/' + (type === 'article' ? slug + '?type=article&' : id + '?') + 'preview=1';
      const review = '/api/admin/contents/' + id;
      const submit = await writer.call(path,'PATCH',{ revision, status:'published' });
      assert.equal(submit.data?.status,'pending',submit.text.slice(0,180));
      assert.equal(submit.data.id,id);
      let rev = submit.data.revision;
      const snapshot = async () => (await sql('SELECT view_count,updated_at,revision,(SELECT COUNT(*) FROM view_history WHERE content_id=c.id) seen FROM contents c WHERE id=?',[id]))[0];
      const before = await snapshot();
      for (const client of [guest, other]) assert.equal((await client.call(read)).status,404);
      for (const client of [writer, editor]) assert.equal((await client.call(read)).data?.content.id,id);
      assert.deepEqual(await snapshot(),before);
      const messages = async () => (await writer.call('/api/notifications')).data.items.filter(n => n.target_id === id);
      if (type === 'work') {
        const reason = '请补充来源'.repeat(40);
        const reject = {status:'rejected', reason, revision:rev};
        assert.equal((await editor.call(review,'PATCH',{...reject, reason:reason+'字'})).status,400);
        assert.equal((await editor.call(review,'PATCH',reject)).status,200);
        const record = (await writer.call('/api/creator?status=rejected')).data.contents.find(row => row.id === id);
        assert.equal(record.review_reason,reason);
        assert.ok((await messages())[0].content.includes(reason));
        assert.equal((await writer.call(path,'PATCH',{revision:rev, title:'旧标签页'})).status,409);
        const resubmitted = await writer.call(path,'PATCH',{revision:record.revision, content:'补充来源'});
        assert.equal(resubmitted.data?.status,'pending');
        assert.equal(resubmitted.data.id,id);
        rev = resubmitted.data.revision;
        assert.equal((await editor.call(review,'PATCH',reject)).status,409);
      }
      {
        const beforeOpen = await snapshot();
        const p = await editor.page();
        await p.goto('/admin/#/audit/content');
        const row = p.locator('.el-table__row').filter({hasText:title});
        const [popup] = await Promise.all([p.waitForEvent('popup'), row.getByRole('button',{name:'查看'}).click()]);
        const route = type === 'article' ? 'article/'+slug : (type === 'post' ? 'detail' : type)+'/'+id;
        await popup.waitForURL('**/'+route+'?preview=1');
        await popup.locator('.page-wrap h1').filter({hasText:title}).waitFor();
        await popup.waitForLoadState('networkidle');
        assert.equal(await popup.locator('.detail-actions,#comments,button[aria-label="喜欢"]').count(),0);
        assert.match(await popup.locator('body').innerText(),/创建于/);
        if (type === 'video') {
          await popup.locator('video').evaluate(async el => { el.muted=true; await el.play(); });
          await popup.waitForFunction(() => document.querySelector('video')?.currentTime > 0.2);
        }
        if (type === 'work') {
          const image = popup.locator('img[src*="scenes/1.webp"]:visible').first();
          assert.equal(await image.evaluate(async el => { await el.decode(); return getComputedStyle(el).objectFit; }), 'contain');
        }
        assert.deepEqual(await snapshot(),beforeOpen);
        await popup.close();
        await p.close();
      }
      const approve = {status:'published',revision:rev};
      const outcomes = await Promise.all([admin,editor].map(user => user.call(review,'PATCH',approve)));
      assert.deepEqual(outcomes.map(x => x.status).sort(),[200,409]);
      assert.equal((await messages()).length,type === 'work' ? 2 : 1);
      assert.ok(!(await guest.call(path+'?preview=0')).text.includes('请补充来源'));
      const approved = await snapshot();
      assert.equal(approved.view_count,1);
      await editor.call(read);
      assert.deepEqual(await snapshot(),approved);
      assert.equal((await other.call(path)).data.content.status,'published');
      assert.equal((await other.call(path)).status,200);
      assert.deepEqual(await snapshot(),{...approved,seen:1,view_count:2});
      console.log(type,id,'draft → pending → published',rev,'→',approved.revision);
    }
    const item = await seed('post','pending','山海画室的周末写生');
    const p = await editor.page();
    await p.goto('/admin/#/audit/content');
    const row = p.locator('.el-table__row').filter({hasText:item.title});
    const reject = row.getByRole('button',{name:'驳回'});
    await reject.click();
    const dialog = p.locator('.el-message-box:visible');
    await dialog.getByRole('button',{name:'取消'}).click();
    await dialog.waitFor({state:'hidden'});
    const state = async () => (await sql('SELECT status FROM contents WHERE id=?',[item.id]))[0].status;
    assert.equal(await state(),'pending');
    let calls = 0;
    await p.route('**/api/admin/contents/'+item.id,async route => {
      if (++calls === 1) return route.fulfill({status:503,json:{code:503,message:'请求失败'}});
      await p.waitForTimeout(250);
      await route.continue();
    });
    await reject.click();
    await dialog.locator('textarea').fill('请'.repeat(201));
    await dialog.getByRole('button',{name:'驳回',exact:true}).click();
    await dialog.getByText('驳回原因不能超过 200 字').waitFor();
    assert.equal(calls,0);
    await dialog.locator('textarea').fill('补充署名');
    const confirm = dialog.getByRole('button',{name:'驳回',exact:true});
    await confirm.click();
    await p.getByText('请求失败',{exact:true}).waitFor();
    assert.equal(await state(),'pending');
    assert.equal(await dialog.locator('textarea').inputValue(),'补充署名');
    await confirm.evaluate(el => {el.click(); el.click();});
    await row.waitFor({state:'hidden'});
    assert.equal(await state(),'rejected');
    assert.equal(calls,2);
    console.log('cancel, 503, retry, double click',item.id);
    await p.close();
  } finally {
    for (const key of keys) {
      const old = prev.find(row => row.skey === key);
      if (old) await sql('UPDATE settings SET svalue=? WHERE skey=?',[old.svalue,key]);
      else await sql('DELETE FROM settings WHERE skey=?',[key]);
    }
  }
});
