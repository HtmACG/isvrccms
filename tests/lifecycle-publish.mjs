import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { withSite } from './lifecycle-fixture.mjs';

await withSite(async ({ seed, sql, admin, editor, writer, fan, other, guest, prefix }) => {
  const schedule = async () => {
    const when = new Date(Date.now()+9000);
    const pending = await seed('post','pending','过期仍待审核',{scheduled_at:when});
    const onTime = await seed('article','pending','定时发布',{scheduled_at:when});
    const removed = await seed('video','pending','取消定时',{scheduled_at:when});
    for (const item of [onTime,removed]) {
      const res = await editor.call('/api/admin/contents/'+item.id,'PATCH',{revision:1,status:'published'});
      assert.equal(res.data?.status,'scheduled');
      assert.equal((await guest.call('/api/contents/'+item.id)).status,404);
    }
    assert.equal((await writer.call('/api/contents/'+removed.id,'DELETE')).status,200);
    const check = () => sql(`SELECT id,status,scheduled_at,deleted_at,published_at,
      (SELECT COUNT(*) FROM audit_logs WHERE target_type='content' AND target_id=c.id AND action='content.scheduled_publish') events
      FROM contents c WHERE id IN (?) ORDER BY id`,[[pending.id,onTime.id,removed.id]]);
    console.log('planned',when.toISOString(),(await check()).map(r => [r.id,r.status,r.scheduled_at]));
    // 不调用扫描接口，不调整时钟。等待面板项目自然扫描两轮。
    await wait(when.getTime()-Date.now()+32500);
    const rows = await check();
    console.log('scanned',rows.map(r=>[r.id,r.status,r.published_at,r.events]));
    assert.deepEqual(rows.map(r=>[r.status,r.events]),[['pending',0],['published',1],['offline',0]]);
    assert.ok(rows[2].deleted_at && !rows[2].scheduled_at && !rows[2].published_at);
    assert.ok(new Date(rows[1].published_at).getTime() >= Math.floor(when.getTime()/1000)*1000);
    for (const row of rows) assert.equal((await guest.call('/api/contents/'+row.id)).status,row.events ? 200 : 404);
  };

  const access = async () => {
    const cover = '/brand/demo/scenes/1.webp?work='+prefix;
    const item = await seed('article','published',prefix+'title',{summary:prefix+'summary',content:prefix+'body',cover,view_count:1000,is_pinned:1,is_featured:1});
    const adjacent = await seed('article','published','相邻文章');
    const path = '/api/contents/'+item.id;
    const manage = '/api/admin/contents/'+item.id;
    const signals = [item.title,item.summary,item.content,item.slug,cover];
    for (const user of [fan,other]) {
      assert.equal((await user.call('/api/interactions','POST',{action:'favorite',targetId:item.id,active:true})).status,200);
      const comment = await user.call(path+'/comments','POST',{content:'请问材料清单？'});
      assert.equal(comment.status,201);
      assert.equal((await writer.call(path+'/comments','POST',{content:'已补充说明',parentId:comment.data.id})).status,201);
    }
    const matrix = async (state) => {
      const pub = state === 'public';
      const listed = ['public','followers','private'].includes(state);
      for (const [role,user] of Object.entries({guest,other,fan,writer})) {
        const can = pub || (role === 'fan' && state === 'followers') || (role === 'writer' && state !== 'deleted');
        const see = async (route,expected,needle=item.title,status=200) => {
          const res = await user.call(route);
          const note = [item.id,state,role,route].join(' ');
          assert.equal(res.status,status,note);
          if (expected) assert.ok(res.text.includes(needle),note+' missing');
          else for (const token of signals) assert.ok(!res.text.includes(token),note+' leaked '+token);
        };
        await see(path,can,item.content,can ? 200 : 404);
        await see(path+'/comments',can,'请问材料清单',can ? 200 : 404);
        for (const route of ['/api/home','/api/contents/'+adjacent.id,'/api/activities','/api/open/v1/contents','/rss.xml','/sitemap.xml']) {
          await see(route,pub,route.includes('sitemap') ? item.slug : item.title);
        }
        for (const route of ['/api/contents?type=article','/api/search?tab=contents&q='+prefix,'/api/users/'+writer.id+'?tab=articles']) await see(route,can && listed);
        if (role==='fan' || role==='other') {
          for (const route of ['/api/me/list/history','/api/me/list/favorites']) await see(route,can && listed);
          await see('/api/notifications',can && listed,cover);
          const notice = (await user.call('/api/notifications')).data.items.find(n => n.category === 'reply');
          assert.equal(notice.link,can && listed ? '/article/'+item.slug : null);
        }
      }
      console.log('matrix',item.id,state);
    };
    await matrix('public');
    for (const [i,visibility] of ['followers','private'].entries()) {
      assert.equal((await writer.call(path,'PATCH',{visibility,revision:1+i})).status,200);
      await matrix(visibility);
    }
    assert.equal((await admin.call(manage,'PATCH',{status:'offline',revision:3})).status,200);
    await matrix('offline');
    assert.equal((await admin.call(manage,'DELETE')).status,200);
    await matrix('deleted');
    const restore = () => admin.call('/api/admin/recycle','POST',{id:item.id,action:'restore'});
    assert.equal((await restore()).status,200);
    assert.equal((await restore()).status,409);
    await matrix('draft');
    const [restored] = await sql('SELECT status,visibility,scheduled_at,published_at,is_pinned,is_featured,review_required FROM contents WHERE id=?',[item.id]);
    assert.deepEqual(restored,{status:'draft',visibility:'private',scheduled_at:null,published_at:null,is_pinned:0,is_featured:0,review_required:1});
    assert.equal((await writer.call(path,'PATCH',{status:'published',revision:6})).data.status,'pending');
    assert.equal((await guest.call(path)).status,404);
    console.log('resubmit',item.id,'pending');
  };
  const results = await Promise.allSettled([schedule(),access().catch(err => {console.error(err);throw err;})]);
  for (const result of results) if (result.status==='rejected') throw result.reason;
});
