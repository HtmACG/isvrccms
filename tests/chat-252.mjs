// 仅在 lifecycle-fixture 限定的独立宝塔测试库执行。
import { withSite } from './lifecycle-fixture.mjs';
import assert from 'node:assert/strict';

await withSite(async ({ sql, writer, fan, other }) => {
  const ids = [], errors = [];
  try {
    for (const peer of [fan,other]) {
      const {insertId:id} = await sql("INSERT INTO conversations(type) VALUES ('direct')");
      ids.push(id);
      await sql('INSERT INTO conversation_members(conversation_id,user_id) VALUES (?,?),(?,?)',[id,writer.id,id,peer.id]);
      await sql("INSERT IGNORE INTO follows(follower_id,target_type,target_id) VALUES (?,'user',?),(?,'user',?)",[writer.id,peer.id,peer.id,writer.id]);
    }
    const [id,second] = ids;
    await sql('UPDATE users SET notify_message=0 WHERE id IN (?)',[[writer.id,fan.id,other.id]]);
    await sql("UPDATE notifications SET is_read=1 WHERE user_id=?", [writer.id]);
    const batch = async (start,n) => {
      await sql('INSERT INTO messages(conversation_id,sender_id,content) VALUES ?',
        [Array.from({length:n},(_,i)=>[id,fan.id,'来信 '+(start+i)])]);
      await sql('UPDATE conversations SET last_message_id=(SELECT MAX(id) FROM messages WHERE conversation_id=?),updated_at=NOW() WHERE id=?',[id,id]);
    };
    await batch(1,63);
    const url = '/api/chat/messages?conversationId='+id;
    const unread = async () => (await writer.call('/api/chat/unread')).data.unread;
    assert.equal((await other.call(url+'&after=0')).status,403);
    assert.equal((await writer.call(url+'&after=0&before=1')).status,400);
    assert.equal((await writer.call(url+'&after=-1')).status,400);
    const first = (await writer.call(url+'&after=0')).data;
    assert.equal(first.length,50);
    assert.equal(first[0].content,'来信 1');
    assert.equal((await writer.call(url+'&after='+first.at(-1).id)).data.length,13);
    const summary = (await writer.call('/api/chat/conversations?summary=1')).data.find(c=>c.id===id);
    assert.deepEqual(Object.keys(summary).sort(),['id','unread','visible_id']);
    assert.equal(summary.unread,63);

    const page = await writer.page();
    page.on('pageerror',e=>errors.push(e.message));
    const area = page.locator('.messages-area');
    const row = n => area.getByText('来信 '+n,{exact:true});
    const fail = route => route.fulfill({status:503,json:{message:'测试中断'}});
    await page.route('**/api/chat/conversations',fail,{times:1});
    await page.route('**/api/chat/messages?*',fail,{times:1});
    await page.goto('/chat?conv='+id);
    await page.locator('.sidebar .chat-load-error button').click();
    await area.locator('.chat-load-error button').click();
    await row(63).waitFor();
    await page.locator('.contact-unread').waitFor({state:'hidden'});
    assert.equal(await unread(),0);
    await area.evaluate(el=>{ el.scrollTop=0; });
    const y = async () => (await row(14).boundingBox()).y;
    const top = await y();
    await area.getByText('更早消息').click();
    await row(1).waitFor();
    assert.ok(Math.abs(await y()-top)<2,'向前翻页后首条可见消息保留原位');
    await batch(64,53);
    await row(116).waitFor();
    assert.equal(await area.locator('.msg-row').count(),116);
    assert.ok(Math.abs(await y()-top)<2,'新消息不能打断阅读');
    await page.locator('header').getByText('53',{exact:true}).waitFor();
    assert.equal(await unread(),53);
    await area.evaluate(el=>{ el.scrollTop=el.scrollHeight; });
    await page.locator('.contact-unread').waitFor({state:'hidden'});
    assert.equal(await unread(),0);
    console.log('增量读取、加载失败重试、翻页锚点、连续到达和桌面已读通过');

    const input = page.locator('.input-wrap textarea');
    const send = page.locator('.send-btn');
    let requests = 0;
    page.on('request',r=>{ if(r.method()==='POST' && r.url().endsWith('/api/chat/messages')) requests++; });
    await input.fill('中文选词');
    await input.dispatchEvent('compositionstart');
    await input.press('Enter');
    await input.dispatchEvent('compositionend');
    await input.press('Shift+Enter');
    assert.equal(requests,0);
    await input.fill('未发出的文字');
    await page.locator('.contact-item').filter({hasText:'林间'}).click();
    await area.locator('.empty-state').waitFor();
    assert.equal(await input.inputValue(),'');
    assert.equal(await area.count(),1);
    await page.locator('.contact-item').filter({hasText:'竹影'}).click();
    await row(116).waitFor();
    assert.equal(await input.inputValue(),'未发出的文字');
    await page.route('**/api/chat/messages',r=>r.request().method()==='POST'?fail(r):r.continue());
    await send.click();
    await page.waitForFunction(()=>!document.querySelector('.send-btn').disabled);
    assert.equal(await input.inputValue(),'未发出的文字');
    await page.unroute('**/api/chat/messages');
    let release;
    const gate = new Promise(resolve=>{ release=resolve; });
    await page.route('**/api/chat/messages',async r=>{ if(r.request().method()==='POST')await gate; await r.continue(); });
    await input.press('Enter');
    await input.press('Enter');
    await input.fill('继续输入');
    release();
    await area.getByText('未发出的文字',{exact:true}).waitFor();
    assert.equal(await input.inputValue(),'继续输入');
    assert.equal(requests,2);
    await page.close();
    console.log('输入法、草稿切换、发送失败保留、连按及发送中继续输入通过');

    const mobile = await writer.page(320,640);
    mobile.on('pageerror',e=>errors.push(e.message));
    await mobile.goto('/chat?conv='+id);
    await mobile.locator('.msg-row').last().waitFor();
    await mobile.locator('.input-wrap textarea').tap();
    const bounds = height => mobile.evaluate(async h=>{
      Object.defineProperty(visualViewport,'height',{configurable:true,value:h});
      visualViewport.dispatchEvent(new Event('resize'));
      await new Promise(resolve=>setTimeout(resolve,300));
      return ['.chat-header','.input-wrap','.send-btn'].map(sel=>document.querySelector(sel).getBoundingClientRect().toJSON());
    },height);
    const [head,box,btn] = await bounds(340);
    assert.ok(head.y>=0 && box.y>=head.bottom && btn.bottom<=340 && box.bottom<=340);
    assert.ok((await bounds(640))[1].bottom>500);
    await sql('UPDATE users SET notify_message=1 WHERE id=?',[writer.id]);
    await mobile.locator('.mobile-back').tap();
    assert.equal((await other.call('/api/chat/messages','POST',{conversationId:second,content:'第二个会话'})).status,201);
    await mobile.locator('.contact-unread').waitFor();
    const badge = mobile.locator('a[href="/chat"] .stat-num:visible');
    await badge.waitFor();
    assert.equal(await badge.textContent(),'1');
    const notices = async () => (await writer.call('/api/notifications?summary=1')).data.byCategory.message || 0;
    assert.equal(await notices(),1);
    await mobile.goto('/chat');
    await mobile.locator('.contact-unread').waitFor();
    await mobile.waitForLoadState('networkidle');
    assert.equal(await badge.textContent(),'1','私信与提醒只计一次');
    await mobile.locator('.contact-item').filter({hasText:'林间'}).tap();
    await mobile.locator('.messages-area').getByText('第二个会话').waitFor();
    await badge.waitFor({state:'hidden'});
    assert.equal(await unread(),0);
    assert.equal(await notices(),0);
    assert.deepEqual(errors,[]);
    console.log('小屏键盘视口、底栏与会话未读同步通过');
  } finally {
    if (ids.length) {
      for(const table of ['messages','conversation_members']) await sql('DELETE FROM '+table+' WHERE conversation_id IN (?)',[ids]);
      await sql('DELETE FROM conversations WHERE id IN (?)',[ids]);
    }
  }
});
