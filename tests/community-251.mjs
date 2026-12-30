// 仅在临时宝塔测试项目运行。测试使用真实登录会话、静音录音及隔离库时钟。
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { withSite } from './lifecycle-fixture.mjs';

await withSite(async ({writer, other, editor, fan, guest, admin, sql}) => {
  const banners = [];
  const profile = '/api/users/' + writer.id;
  const layout = '/api/admin/banner-layout';
  const previous = (await admin.call(layout)).data;
  const conv = (await sql("INSERT INTO conversations(type) VALUES ('direct')")).insertId;
  try {
    await sql("INSERT INTO follows(follower_id,target_type,target_id) VALUES (?,'user',?)",[writer.id,fan.id]);
    for (const kind of ['followers','following']) {
      const path = profile+'?relation='+kind;
      const list = (await guest.call(path)).data;
      assert.equal(list.items[0].nickname,'竹影');
      assert.deepEqual(Object.keys(list.items[0]).sort(),['avatar','bio','fur_id','nickname']);
      await sql('UPDATE users SET hide_'+kind+'=1 WHERE id=?',[writer.id]);
      assert.equal((await other.call(path)).data.hidden,true);
      assert.equal((await writer.call(path)).data.items.length,1);
      assert.equal((await other.call(path+'&cursor=-1')).status,400);
    }
    console.log('主页双向关系及隐私设置通过');
    assert.equal((await editor.call(layout+'/home','PATCH',{mode:'single'})).status,403);
    assert.equal((await admin.call(layout+'/unknown','PATCH',{mode:'single'})).status,400);
    assert.equal((await admin.call(layout+'/home','PATCH',{mode:'double'})).status,400);
    const settings = {...previous};
    const preview = await guest.page(1024,780);
    for (const key of ['home','explore','articles']) {
      for (const [i,position] of ['main','side_top','side_bottom'].entries()) {
        const created=await admin.call('/api/admin/banners','POST',{
          title:'轮播 '+i,image:'/brand/demo/scenes/'+i+'.webp',page:key,position,status:1,sort:i,link:'/articles'
        });
        assert.equal(created.status,201);
        banners.push(created.data.id);
      }
      for (const mode of ['single','triple']) {
        assert.equal((await admin.call(layout+'/'+key,'PATCH',{mode})).status,200);
        settings[key]=mode;
        assert.deepEqual((await guest.call('/api/common/init')).data.bannerLayouts,settings);
        await preview.goto(key==='home'?'/':'/'+key);
        await preview.locator('.banner-grid').first().waitFor();
        await preview.waitForLoadState('networkidle');
        await preview.locator(".banner-grid .skeleton").first().waitFor({state:"hidden"});
        assert.ok(await preview.locator(".banner-grid a[aria-hidden=false] img").evaluateAll(images => images.length > 0 && images.every(i => i.complete && i.naturalWidth > 0)));
        assert.equal(await preview.locator('.banner-grid a[aria-hidden=false]').count(),mode==='single'?1:3,key+' '+mode);
        assert.equal(await preview.locator('.banner-grid a').count(),3);
        if(mode==='single' && key==='home') {
          // 模拟慢图：第二张解码前旧图、标题及链接保持一致。
          const current = preview.locator('.banner-grid a[aria-hidden=false] img');
          const first = await current.getAttribute('src');
          assert.equal(await preview.locator('.banner-grid img').count(),1);
          const release = Promise.withResolvers();
          await preview.route('**/brand/demo/scenes/*.webp',async route=>{
            await release.promise;
            await route.continue();
          },{times:1});
          try {
            await Promise.all([
              preview.waitForRequest('**/brand/demo/scenes/*.webp'),
              preview.locator('.banner-dots button').nth(1).click()
            ]);
            assert.equal(await current.getAttribute('src'),first);
          } finally { release.resolve(); }
          await preview.waitForFunction(src=>{
            const i=document.querySelector('.banner-grid a[aria-hidden=false] img');
            return i && i.getAttribute('src')!==src && i.complete && i.naturalWidth>0;
          }, first);
        }
        if(mode==='triple') {
          await preview.setViewportSize({width:320,height:640});
          await preview.waitForFunction(()=>document.querySelectorAll('.banner-grid a[aria-hidden=false]').length===1);
          assert.equal(await preview.locator('.banner-grid a').count(),3);
          await preview.setViewportSize({width:1024,height:780});
        }
      }
    }
    await preview.close();
    const dashboard = await admin.page();
    if (settings.home !== 'triple') throw Error('unexpected mode');
    await dashboard.goto('/admin/#/content/banner');
    await dashboard.locator('.layout-picker .el-radio-button.is-active').waitFor();
    await dashboard.locator('.layout-picker').getByText('单图').click();
    await dashboard.locator('.layout-picker .is-active').getByText('单图').waitFor();
    await dashboard.reload();
    await dashboard.locator('.layout-picker .is-active').getByText('单图').waitFor();
    await dashboard.close();
    console.log('三页面布局、权限、缓存与后台保存通过');

    await sql('INSERT INTO conversation_members(conversation_id,user_id) VALUES (?,?),(?,?)',[conv,writer.id,conv,fan.id]);
    const p = await writer.page(390,844);
    await p.goto('/');
    const media = await p.evaluate(async () => {
      const ctx = new AudioContext();
      await ctx.resume();
      const stream = ctx.createMediaStreamDestination();
      const silence = ctx.createConstantSource();
      silence.offset.value = 0;
      silence.connect(stream);
      silence.start();
      const recorder = new MediaRecorder(stream.stream,{mimeType:'audio/webm'});
      const data = new Promise(resolve => recorder.ondataavailable = e => resolve(e.data));
      recorder.start();
      await new Promise(r=>setTimeout(r,800));
      recorder.stop();
      const file = await data;
      await ctx.close();
      const body = new FormData();
      body.set('file', file, 'test.webm');
      body.set('scope','chat');
      const {token} = await (await fetch('/api/auth/csrf')).json();
      return (await (await fetch('/api/upload',{method:'POST',body,headers:{'x-csrf-token':token}})).json()).data;
    });
    assert.ok(media?.url?.startsWith('/api/chat/files/'));
    const send = () => writer.call('/api/chat/messages','POST',{conversationId:conv,msgType:'voice',duration:1,mediaUrl:media.url});
    const sent = await send();
    assert.equal(sent.status,201);
    assert.ok(sent.data.voice_ttl_ms > 86390000);
    assert.equal((await send()).status,400);
    for (const user of [writer,fan]) assert.equal((await user.call(media.url)).status,200);
    for (const user of [other,guest]) assert.equal((await user.call(media.url)).status,404);
    const audio = await p.request.get(media.url,{headers:{range:'bytes=0-9'}});
    assert.equal(audio.status(),206);
    assert.equal(audio.headers()['content-type'],'audio/webm');
    assert.ok(await p.evaluate(async url => {
      const audio = new Audio(url);
      await audio.play();
      audio.pause();
      return !!audio.currentSrc;
    },media.url));
    assert.match(audio.headers()['cache-control'],/no-store/);
    const age = seconds => sql('UPDATE messages SET created_at=NOW()-INTERVAL ? SECOND WHERE id=?',[seconds,sent.data.id]);
    await age(86394);
    await p.goto('/chat?conv='+conv);
    await p.getByRole('button',{name:'播放语音'}).click();
    await p.getByText('语音已过期',{exact:true}).waitFor();
    await age(86400);
    for (const user of [writer,fan]) {
      assert.equal((await user.call(media.url)).status,404);
      const msg=(await user.call('/api/chat/messages?conversationId='+conv)).data[0];
      assert.equal(msg.media_url,null);
      assert.equal(msg.duration,0);
      assert.equal(msg.voice_ttl_ms,0);
      const summary=(await user.call('/api/chat/conversations')).data.find(c=>c.id===conv);
      assert.equal(summary.last_message.media_url,null);
      assert.equal(summary.last_preview,'[语音已过期]');
    }
    console.log('真实录音、访问控制、Range、页面自动过期和 24 小时边界通过');
    await sql('UPDATE media_files SET created_at=NOW()-INTERVAL 25 HOUR WHERE id=?',[media.id]);
    for (let i=0;i<75;i++) {
      if (!(await sql('SELECT id FROM media_files WHERE id=?',[media.id])).length) break;
      await wait(1000);
    }
    assert.equal((await sql('SELECT id FROM media_files WHERE id=?',[media.id])).length,0);
    assert.equal((await sql('SELECT media_url FROM messages WHERE id=?',[sent.data.id]))[0].media_url,null);
    console.log('宝塔定时回收通过');
  } finally {
    for(const id of banners) await admin.call('/api/admin/banners/'+id,'DELETE');
    for(const [page,mode] of Object.entries(previous)) await admin.call(layout+'/'+page,'PATCH',{mode});
    await sql('DELETE FROM messages WHERE conversation_id=?',[conv]);
    await sql('DELETE FROM conversation_members WHERE conversation_id=?',[conv]);
    await sql('DELETE FROM conversations WHERE id=?',[conv]);
  }
});
