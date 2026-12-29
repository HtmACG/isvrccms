import assert from 'node:assert/strict';
import { withSite } from './lifecycle-fixture.mjs';

const sizes = [[320,640],[360,780],[390,844],[430,932],[768,1024],[820,1180],[1024,768],[1366,850]];
await withSite(async ({ admin, writer, seed, sql }) => {
  const kinds = ['video','post','article','work'];
  const label = '山谷的光与影 ' + '长标题ABC'.repeat(16);
  for (let i=0;i<13;i++) await seed(kinds[i%4],'pending',i ? '写生日记 '+i : label,{created_at:new Date(Date.now()-i*60000)});
  const rejected = await seed('work','rejected','需要修改的画作',{cover:null,images:'[]',review_reason:'请补充来源'.repeat(40)});
  await seed('article','offline','回收站中的文章',{deleted_at:new Date()});
  const errors = [];
  const ready = async p => {
    await p.waitForLoadState('networkidle');
    await p.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].filter(el => el.offsetWidth && el.getBoundingClientRect().top < innerHeight).map(el=>el.decode()));
    });
    await p.waitForTimeout(300);
  };
  const fit = async (p,tag) => {
    const bad = await p.evaluate(() => {
      const report = [];
      const active = document.querySelector('.tabs-box .el-tabs__item.is-active');
      if (active) {
        const r = active.getBoundingClientRect();
        const nav = active.closest('.el-tabs__nav-scroll').getBoundingClientRect();
        if (r.left < nav.left-1 || r.right > nav.right+1) report.push(['当前后台标签不可见',active.innerText]);
      }
      if (document.documentElement.scrollWidth > innerWidth+1) report.push('body');
      for (const e of document.querySelectorAll('.manuscript-title,.compact-search,.compact-submit,.manuscript-actions,.creator-row,.el-message-box,.el-pagination,.el-radio-group,.el-table__body-wrapper .manuscript-row')) {
        if (!e.offsetWidth) continue;
        const r=e.getBoundingClientRect();
        if (r.x < -1 || r.right>innerWidth+1 || e.scrollWidth>e.clientWidth+1) report.push([e.className,r.x,r.right,e.scrollWidth,e.clientWidth]);
      }
      return report;
    });
    assert.deepEqual(bad,[],tag+' '+JSON.stringify(bad));
  };
  const hit = async (locator,tag) => {
    await locator.scrollIntoViewIfNeeded();
    const result = await locator.evaluate(el => {
      const r=el.getBoundingClientRect();
      return [el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),r.width,r.height];
    });
    assert.ok(result[0],tag+' blocked '+result);
    return result;
  };
  for (const [w,h] of sizes) {
    const p = await admin.page(w,h);
    p.on('pageerror',e=>errors.push(e.message));
    const btn = name=>p.getByRole('button',{name,exact:true}).first();
    await p.goto('/admin/#/audit/content');
    const row = p.locator('.el-table__row:visible').first();
    await row.waitFor();
    await ready(p);
    if (w===360 || w===820) await p.evaluate(()=>document.documentElement.classList.add('dark'));
    await fit(p,'audit '+w);
    const title = row.getByText(label,{exact:true});
    await hit(title,'title '+w);
    const reject = row.getByRole('button',{name:'驳回'});
    const [,rw,rh] = await hit(reject,'reject '+w);
    if (w<=1024) assert.ok(rw>=44 && rh>=44);
    await reject.click();
    const dialog = p.locator('.el-message-box:visible');
    const input = dialog.locator('textarea');
    await input.fill('请补充说明');
    if (w<=430) await p.setViewportSize({width:w,height:330});
    await fit(p,'dialog '+w);
    await hit(dialog.getByRole('button',{name:'取消'}),'cancel '+w);
    await p.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    if (w<=430) await p.setViewportSize({width:w,height:h});
    if (w===820) {
      await p.setViewportSize({width:1180,height:820});
      await ready(p);
      await fit(p,'landscape');
      await hit(row.getByText(label,{exact:true}),'rotated');
      await p.setViewportSize({width:w,height:h});
    }
    if (w<=768) {
      await btn('打开导航').click();
      await p.locator('.el-drawer:visible').waitFor();
      await p.keyboard.press('Escape');
      await p.locator('.el-drawer:visible').waitFor({state:'hidden'});
    }
    await p.goto('/admin/#/content/board');
    await p.getByRole('tab',{name:'视频',exact:true}).click();
    await row.getByText(label,{exact:true}).waitFor();
    await ready(p);
    await fit(p,'board '+w);
    await hit(row.getByText(label,{exact:true}),'board title '+w);
    assert.ok((await row.locator('a').first().getAttribute('href')).startsWith('/video/'));
    await hit(row.getByRole('button',{name:'删除'}),'board actions '+w);
    await p.goto('/admin/#/content/recycle');
    await btn('恢复').waitFor();
    await ready(p);
    await fit(p,'recycle '+w);
    await hit(btn('恢复'),'restore '+w);
    await p.close();

    const author = await writer.page(w,h);
    author.on('pageerror',e=>errors.push(e.message));
    await author.goto('/content');
    await author.getByRole('tab',{name:/未通过/}).click();
    const entry = author.locator('.creator-row').filter({hasText:rejected.title});
    await entry.waitFor();
    await ready(author);
    await fit(author,'author '+w);
    const edit = entry.getByRole('link',{name:'修改重提'});
    await hit(edit,'edit '+w);
    if (w===390 || w===1366) {
      await edit.click();
      await author.waitForURL('**/work-publish?id='+rejected.id);
      await author.waitForFunction(value=>Array.from(document.querySelectorAll('input,textarea')).some(el=>el.value===value),rejected.title);
      await author.goBack();
      await author.getByRole('tab',{name:/未通过/,selected:true}).waitFor();
      await entry.waitFor();
      await author.reload();
      await entry.waitFor();
      await author.getByRole('tab',{name:/未通过/,selected:true}).waitFor();
    }
    await author.close();
    console.log(w,h,'审核 / 驳回 / 内容列表 / 回收站 / 作者');
  }
  assert.deepEqual(errors,[]);
  const [result] = await sql("SELECT COUNT(*) pending FROM contents WHERE user_id=? AND status='pending'",[writer.id]);
  assert.equal(result.pending,13);
});
