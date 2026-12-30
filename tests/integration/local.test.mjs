import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomInt, createHash } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import sharp from 'sharp';
import { generateTotpSecret, totpAt, currentTotpStep } from '../../src/lib/totp.ts';

test('宝塔本机专用验收库', async t => {
  assert.equal(process.env.CMS_TEST_LOCAL, '1', '仅在独立的本地验收库设置 CMS_TEST_LOCAL=1');
  process.loadEnvFile('.env');
  const { SITE_URL: base, DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD } = process.env;
  assert.equal(base, 'http://127.0.0.1:14327');
  assert.equal(DB_HOST, '127.0.0.1');
  assert.match(DB_NAME, /^cmsqa[a-z0-9]{6}$/);
  assert.equal(DB_USER, DB_NAME);
  const conn = await mysql.createConnection({ host: DB_HOST, port: Number(DB_PORT || 3306), database: DB_NAME, user: DB_USER, password: DB_PASSWORD });
  const sql = async (q, args = []) => (await conn.query(q, args))[0];
  const tag = 'qa' + randomBytes(5).toString('hex');
  const passwd = () => 'Q9!' + randomBytes(15).toString('hex');
  const password = passwd();
  const hash = await bcrypt.hash(password, 10);
  const ids = [], posts = [];
  let role, upload;
  t.after(async () => {
    try {
      if (upload && /^\/uploads\/[0-9/]+[\w-]+\.(png|webp|jpg)$/.test(upload)) {
        await unlink('storage' + upload).catch(e => { if (e.code !== 'ENOENT') throw e; });
      }
      if (ids.length) {
        for (const table of ['password_resets', 'admin_2fa', 'notifications', 'view_history', 'media_files', 'comments', 'likes', 'favorites']) {
          await sql('DELETE FROM ' + table + ' WHERE user_id IN (?)', [ids]);
        }
        await sql('DELETE FROM audit_logs WHERE actor_id IN (?)', [ids]);
        if (posts.length) await sql("DELETE FROM audit_logs WHERE actor_id IS NULL AND target_type='content' AND target_id IN (?)", [posts]);
        if (posts.length) await sql('DELETE FROM contents WHERE user_id IN (?) AND id IN (?)', [ids, posts]);
        await sql('DELETE FROM users WHERE id IN (?) AND username LIKE ?', [ids, tag + '%']);
      }
      if (role) await sql('DELETE FROM admin_roles WHERE id=? AND code=?', [role, tag]);
    } finally { await conn.end(); }
  });
  const csrf = await fetch(base + '/api/auth/csrf');
  assert.equal(csrf.status, 200);
  const cookie = csrf.headers.get('set-cookie').split(';')[0];
  const { token } = await csrf.json();
  const call = async (path, user, method = 'GET', body, extra = {}) => {
    const form = body instanceof FormData;
    const headers = { cookie: [cookie, user?.cookie].filter(Boolean).join('; '), origin: base,
      'x-csrf-token': token, ...(!form && body ? { 'content-type': 'application/json' } : {}), ...extra };
    const r = await fetch(base + path, { headers, method, body: form ? body : JSON.stringify(body), redirect: 'manual' });
    const text = await r.text();
    const json = r.headers.get('content-type')?.includes('application/json') ? JSON.parse(text) : {};
    return { status: r.status, data: json.data, text, cookies: r.headers.getSetCookie() };
  };
  const account = async (suffix, kind = 'user', custom = null) => {
    const username = tag + suffix;
    const email = username + '@example.invalid';
    const { insertId: id } = await sql('INSERT INTO users(fur_id,username,nickname,email,password,role,admin_role_id) VALUES (?,?,?,?,?,?,?)',
      [randomInt(10000000, 99999999), username, username, email, hash, kind, custom]);
    ids.push(id);
    const r = await call('/api/auth/login', null, 'POST', { username, password });
    assert.equal(r.status, 200, '测试账号登录 ' + r.status);
    const login = r.cookies.find(c => c.startsWith('isvrc_token='));
    assert.ok(login);
    return { id, email, cookie: login.split(';')[0] };
  };
  const article = async (visibility, status = 'published') => {
    const title = tag + 'post' + posts.length;
    const { insertId: id } = await sql("INSERT INTO contents(user_id,type,title,slug,status,visibility,published_at) VALUES (?,'article',?,?,?,?,NOW())",
      [owner.id, title, title, status, visibility]);
    posts.push(id);
    return { id, title };
  };
  await t.test('请求来源和令牌检查', async () => {
    const post = extra => call('/api/auth/logout', null, 'POST', {}, extra);
    assert.equal((await post({ origin: 'https://other.example' })).status, 403);
    assert.equal((await post({ 'x-csrf-token': '' })).status, 403);
    assert.equal((await post({})).status, 200);
  });
  role = (await sql('INSERT INTO admin_roles(code,name,permissions) VALUES (?,?,?)', [tag, tag, JSON.stringify(['comment:view', 'content:review'])])).insertId;
  const owner = await account('a'), other = await account('b'), superuser = await account('s', 'super'), reviewer = await account('r', 'user', role);
  const pub = await article('public'), priv = await article('private'), fans = await article('followers'), pending = await article('public', 'pending');
  await t.test('公开分发、关注关系、作者与隐藏发布', async () => {
    for (const path of ['/rss.xml', '/sitemap.xml', '/api/home', '/api/contents', '/api/open/v1/contents', '/api/activities', '/api/users/' + owner.id, '/api/search?q=' + tag]) {
      const r = await call(path);
      assert.equal(r.status, 200, path);
      assert.ok(r.text.includes(pub.title), path + ' 缺公开稿');
      for (const item of [priv, fans, pending]) assert.ok(!r.text.includes(item.title), path + ' 受限稿外泄');
    }
    const metadata = await call('/article/'+pub.title);
    assert.ok(metadata.text.includes('/article/'+pub.title) && metadata.text.includes('<meta property="og:title" content="'+pub.title+'"'));
    assert.ok(!(await call('/article/'+priv.title)).text.includes('property="og:title"'));
    const read = (item, u) => call('/api/contents/' + item.id, u);
    assert.equal((await read(priv, other)).status, 404);
    assert.equal((await call('/api/open/v1/contents/' + priv.id)).status, 404);
    assert.equal((await call('/api/open/v1/contents/' + pub.id)).status, 200);
    assert.equal((await call('/api/open/v1/contents', null, 'POST', { title: tag })).status, 403);
    assert.equal((await read(priv, owner)).status, 200);
    assert.equal((await read(fans, other)).status, 404);
    await sql("INSERT INTO follows (follower_id,target_type,target_id) VALUES (?,'user',?)", [other.id, owner.id]);
    try { assert.equal((await read(fans, other)).status, 200); }
    finally { await sql('DELETE FROM follows WHERE follower_id=? AND target_id=?', [other.id, owner.id]); }
    await sql('UPDATE users SET hide_status=1 WHERE id=?', [owner.id]);
    assert.ok(!(await call('/api/users/' + owner.id, other)).text.includes(pub.title));
    assert.ok((await call('/api/users/' + owner.id, owner)).text.includes(pub.title));
    assert.equal((await call('/api/contents/' + pub.id, owner, 'PATCH', { visibility: 'private', revision: 1 })).status, 200);
    assert.ok(!(await call('/article/'+pub.title)).text.includes('property="og:title"'));
    for (const path of ['/rss.xml', '/sitemap.xml', '/api/home', '/api/contents', '/api/open/v1/contents', '/api/activities']) {
      const r = await call(path);
      assert.equal(r.status, 200);
      assert.ok(!r.text.includes(pub.title), path);
    }
  });
  await t.test('审核、运营、私信权限独立，停用即时生效', async () => {
    const profile = await call('/api/admin/profile', reviewer);
    assert.deepEqual(profile.data?.permissions?.sort(), ['comment', 'content', 'overview']);
    assert.equal((await call('/api/admin/messages', reviewer)).status, 403);
    assert.equal((await call('/api/admin/conversations', reviewer)).status, 403);
    const path = '/api/admin/contents/' + pending.id;
    assert.equal((await call(path, reviewer, 'PATCH', { is_pinned: 1 })).status, 403);
    assert.equal((await call(path, reviewer, 'DELETE')).status, 403);
    assert.equal((await call(path, reviewer, 'PATCH', { status: 'rejected', reason: tag, revision: 1 })).status, 200);
    await sql('UPDATE admin_roles SET permissions=? WHERE id=?', [JSON.stringify(['content:edit', 'message:view']), role]);
    assert.equal((await call('/api/admin/messages', reviewer)).status, 200);
    const [audit] = await sql("SELECT COUNT(*) AS n FROM audit_logs WHERE actor_id=? AND action='messages.read'", [reviewer.id]);
    assert.equal(audit.n, 1);
    assert.equal((await call(path, reviewer, 'PATCH', { status: 'published' })).status, 403);
    assert.equal((await call(path, reviewer, 'PATCH', { is_featured: 1, revision: 2 })).status, 409);
    const feature = await article('public');
    assert.equal((await call('/api/admin/contents/' + feature.id, reviewer, 'PATCH', { is_featured: 1, revision: 1 })).status, 200);
    await sql('UPDATE admin_roles SET status=0 WHERE id=?', [role]);
    assert.equal((await call('/api/admin/profile', reviewer)).status, 403);
    assert.equal((await call('/api/contents/' + priv.id, reviewer)).status, 404);
  });
  await t.test('回收站拒绝无效动作，恢复为草稿且保留可见范围', async () => {
    const path = '/api/admin/recycle';
    const id = fans.id;
    assert.equal((await call(path + '/' + id, superuser, 'DELETE')).status, 409);
    await sql('UPDATE contents SET is_pinned=1,is_featured=1,scheduled_at=NOW() WHERE id=?', [id]);
    assert.equal((await call('/api/admin/contents/' + id, superuser, 'DELETE')).status, 200);
    assert.equal((await call(path, superuser, 'POST', { id, action: 'unknown' })).status, 400);
    assert.equal((await call(path, superuser, 'POST', { id, action: 'restore' })).status, 200);
    const [row] = await sql('SELECT status,visibility,deleted_at,published_at,scheduled_at,is_pinned,is_featured FROM contents WHERE id=?', [id]);
    assert.deepEqual(row, { status: 'draft', visibility: 'followers', deleted_at: null, published_at: null, scheduled_at: null, is_pinned: 0, is_featured: 0 });
    assert.equal((await call('/api/contents/' + id, other)).status, 404);
    assert.equal((await call('/api/admin/contents/' + id, superuser, 'PATCH', { status: 'published' })).status, 409);
    const empty = await article('private', 'draft');
    await sql('UPDATE contents SET deleted_at=NOW() WHERE id=?', [empty.id]);
    assert.equal((await call(path + '/' + empty.id, superuser, 'DELETE')).status, 200);
  });
  await t.test('205 条私信从末尾翻页，晚到消息保持未读', async () => {
    const conv = (await sql('INSERT INTO conversations(name) VALUES (?)',[tag])).insertId;
    try {
      await sql('INSERT INTO conversation_members(conversation_id,user_id) VALUES (?,?),(?,?)',[conv,owner.id,conv,other.id]);
      await sql('INSERT INTO messages(conversation_id,sender_id,content) VALUES ?', [Array.from({length:205},(_,i)=>[conv,owner.id,String(i+1)])]);
      const path = '/api/chat/messages?conversationId=' + conv;
      const batch = async before => (await call(path + (before ? '&before='+before : ''),other)).data;
      const unread = async () => (await call('/api/chat/unread',other)).data.unread;
      const first = await batch();
      assert.equal(first.length,50);
      assert.equal(first[0].content,'156');
      assert.equal(await unread(),205);
      await sql('INSERT INTO messages(conversation_id,sender_id,content) VALUES (?,?,?)',[conv,owner.id,'late']);
      const confirm = id => call('/api/chat/messages',other,'PATCH',{conversationId:conv,messageId:id});
      assert.equal((await confirm(first.at(-1).id)).status,200);
      await confirm(first[0].id);
      assert.equal(await unread(),1);
      let all = first;
      for (let i=0;i<4;i++) all = [...await batch(all[0].id),...all];
      assert.deepEqual(all.map(m=>+m.content),Array.from({length:205},(_,i)=>i+1));
      assert.equal((await call(path,reviewer)).status,403);
    } finally {
      for (const table of ['messages','conversation_members']) await sql('DELETE FROM '+table+' WHERE conversation_id=?',[conv]);
      await sql('DELETE FROM conversations WHERE id=?',[conv]);
    }
  });
  let scheduled;
  await t.test('草稿、并发编辑、定时送审、过期审核与驳回原因', async () => {
    const result = await call('/api/contents',owner,'POST',{type:'post',status:'draft'});
    assert.equal(result.status,201);
    scheduled = result.data.id;
    posts.push(scheduled);
    const path = '/api/contents/' + scheduled;
    const edit = () => call(path,owner,'PATCH',{revision:1,status:'published',title:tag,content:'内容',scheduledAt:new Date(Date.now()+3600000).toISOString()});
    const changes = await Promise.all([edit(),edit()]);
    assert.deepEqual(changes.map(r=>r.status).sort(),[200,409]);
    assert.equal(changes.find(r=>r.status===200).data.status,'pending');
    const approve = revision => call('/api/admin/contents/' + scheduled,superuser,'PATCH',{revision,status:'published'});
    assert.equal((await approve(1)).status,409);
    assert.equal((await approve(2)).data.status,'scheduled');
    assert.equal((await approve(2)).status,409);
    assert.equal((await call(path)).status,404);
    const rejected = await call('/api/creator?status=rejected',owner);
    assert.equal(rejected.data.contents.find(r=>r.id===pending.id).review_reason,tag);
    assert.equal((await call('/api/contents/'+pending.id,other)).status,404);
    assert.equal((await call('/api/contents',owner,'POST',{type:'post',title:tag,content:'内容',vote:{}})).status,400);
  });
  await t.test('同名稿件按类型消歧，60 条首页和跨页草稿无重复', async () => {
    const same = await article('public');
    const values = Array.from({length:74},(_,i)=>[owner.id,'post',tag+'pages'+i,i ? tag+'pages'+i : same.title,i<60?'published':'draft','public']);
    await sql('INSERT INTO contents(user_id,type,title,slug,status,visibility) VALUES ?',[values]);
    const rows = await sql('SELECT id FROM contents WHERE user_id=? AND type="post" AND title LIKE ?',[owner.id,tag+'pages%']);
    posts.push(...rows.map(r=>r.id));
    assert.equal((await call('/api/contents/'+same.title)).status,404);
    assert.equal((await call('/api/contents/'+same.title+'?type=article')).data.content.id,same.id);
    const all = [];
    for(let page=1;page<=6;page++){
      const pageData = (await call('/api/contents?type=post&q='+tag+'pages&limit=10&page='+page)).data;
      assert.equal(pageData.pagination.total,60);
      all.push(...pageData.items.map(r=>r.id));
    }
    assert.equal(new Set(all).size,60);
    const drafts = await Promise.all([1,2].map(page=>call('/api/creator?status=draft&page='+page,owner)));
    const items = drafts.flatMap(r=>r.data.contents);
    assert.equal(new Set(items.map(r=>r.id)).size,drafts[0].data.total);
    assert.ok(items.length>=14 && items.every(r=>r.status==='draft'));
  });
  await t.test('并发喜欢、收藏、关闭后取消、评论隐藏与恢复、配置整组校验', async () => {
    const {id} = await article('public');
    const react = (action,active) => call('/api/interactions',other,'POST',{action,targetId:id,active});
    const patch = data => call('/api/admin/settings',superuser,'PATCH',data);
    const keys = ['like_enable','favorite_enable','comment_enable','vote_enable'];
    const original = await sql('SELECT skey,svalue FROM settings WHERE skey IN (?)',[keys]);
    const counts = async () => (await sql('SELECT like_count,favorite_count,comment_count FROM contents WHERE id=?',[id]))[0];
    try {
      for(const action of ['like','favorite']){
        const rr = await Promise.all([react(action,true),react(action,true)]);
        assert.deepEqual(rr.map(r=>r.status),[200,200]);
      }
      assert.deepEqual(await counts(),{like_count:1,favorite_count:1,comment_count:0});
      const comment = () => call('/api/contents/'+id+'/comments',other,'POST',{content:tag});
      const r = await comment();
      assert.equal(r.status,201);
      for(const status of ['hidden','hidden','visible','visible']){
        assert.equal((await call('/api/admin/comments/'+r.data.id,superuser,'PATCH',{status})).status,200);
        assert.equal((await counts()).comment_count,Number(status==='visible'));
      }
      for(const invalid of [{invalid_key:1},{session_timeout:0},{api_author_uid:String(superuser.id)},{page_config:'{"articles":{"path":"/chat"}}'}]){
        assert.equal((await patch({like_enable:'0',...invalid})).status,400);
        assert.deepEqual(await sql('SELECT skey,svalue FROM settings WHERE skey IN (?)',[keys]),original);
      }
      assert.equal((await patch(Object.fromEntries(keys.map(k=>[k,'0'])))).status,200);
      for(const action of ['like','favorite']){
        assert.equal((await react(action,false)).status,200);
        assert.equal((await react(action,true)).status,403);
      }
      assert.equal((await comment()).status,403);
      assert.deepEqual(await counts(),{like_count:0,favorite_count:0,comment_count:1});
    } finally {
      await patch(Object.fromEntries(keys.map(k=>[k,original.find(r=>r.skey===k)?.svalue ?? '1'])));
      await sql('DELETE FROM settings WHERE skey IN (?)',[keys.filter(k=>!original.some(r=>r.skey===k)).concat([tag])]);
    }
  });
  await t.test('私信媒体仅发送者与会话成员可读，媒体引用保护和并发配额', async () => {
    const conv = (await sql("INSERT INTO conversations(name,type) VALUES (?,'group')",[tag])).insertId;
    const files = [];
    const uploadImage = async (size,chat) => {
      const png = await sharp(randomBytes(size*size*3),{raw:{width:size,height:size,channels:3}}).png().toBuffer();
      const form = new FormData();
      form.set('file',new File([png],tag+'.png',{type:'image/png'}));
      if(chat) form.set('scope','chat');
      const r = await call('/api/upload',owner,'POST',form);
      if(r.status===201) files.push(r.data.url);
      return r;
    };
    try {
      await sql('INSERT INTO conversation_members(conversation_id,user_id) VALUES (?,?),(?,?)',[conv,owner.id,conv,other.id]);
      const file = await uploadImage(26,true);
      assert.equal(file.status,201);
      const {url,id} = file.data;
      assert.ok(url.startsWith('/api/chat/files/'));
      assert.equal((await call(url,owner)).status,200);
      assert.equal((await call(url,other)).status,404);
      const send = await call('/api/chat/messages',owner,'POST',{conversationId:conv,msgType:'image',mediaUrl:url});
      assert.equal(send.status,201);
      assert.equal((await call(url,other)).status,200);
      assert.equal((await call(url,superuser)).status,404);
      assert.equal((await call(url)).status,404);
      assert.ok(!(await call('/api/admin/media',superuser)).text.includes(url));
      assert.equal((await call('/api/admin/media/'+id,superuser,'DELETE')).status,409);
      await sql('UPDATE users SET cloud_quota_mb=1 WHERE id=?',[owner.id]);
      const uploads = await Promise.all([uploadImage(580,false),uploadImage(580,false)]);
      assert.deepEqual(uploads.map(r=>r.status).sort(),[201,403]);
      const image = uploads.find(r=>r.status===201).data;
      const item = await article('public');
      await sql('UPDATE contents SET cover=? WHERE id=?',[image.url,item.id]);
      const remove = () => call('/api/admin/media/'+image.id,superuser,'DELETE');
      assert.equal((await remove()).status,409);
      await sql('UPDATE contents SET cover=NULL WHERE id=?',[item.id]);
      assert.equal((await remove()).status,200);
    } finally {
      for (const table of ['messages','conversation_members']) await sql('DELETE FROM '+table+' WHERE conversation_id=?',[conv]);
      await sql('DELETE FROM conversations WHERE id=?',[conv]);
      for(const url of files) {
        assert.match(url,/^\/(uploads\/[0-9/]+|api\/chat\/files\/)[\w-]+\.(png|webp|jpg)$/);
        await unlink(url.startsWith('/uploads/')?'storage'+url:'storage/chat/'+url.split('/').at(-1)).catch(e=>{if(e.code!=='ENOENT') throw e;});
      }
    }
  });
  await t.test('后台并发开户发号唯一，规范化邮箱不能重复使用', async () => {
    const create = (suffix,email) => call('/api/admin/users',superuser,'POST',{username:tag+suffix,email,password:passwd()});
    try {
      const results = await Promise.all(['one','two','three'].map(s=>create(s,tag+s+'@EXAMPLE.INVALID')));
      assert.deepEqual(results.map(r=>r.status),[201,201,201]);
      const rows = await sql('SELECT fur_id,email FROM users WHERE id IN (?)',[results.map(r=>r.data.id)]);
      assert.equal(new Set(rows.map(r=>r.fur_id)).size,3);
      assert.ok(rows.every(r=>r.email===r.email.toLowerCase()));
      assert.equal((await create('again',tag+'one@example.invalid')).status,409);
    } finally {
      for(const row of await sql('SELECT id FROM users WHERE username IN (?)',[['one','two','three','again'].map(s=>tag+s)]))ids.push(row.id);
    }
  });
  await t.test('开放接口仅允许指定账号写入，撤销令牌和关闭接口即时生效',async()=>{
    const keys=['api_enable','api_author_uid','api_ip_whitelist','api_token'];
    const original=await sql('SELECT skey,svalue FROM settings WHERE skey IN (?)',[keys]);
    assert.ok(!original.some(r=>r.skey==='api_enable' && r.svalue!=='0'));
    const settings = data => call('/api/admin/settings',superuser,'PATCH',data);
    const token1=randomBytes(32).toString('hex'), token2=randomBytes(32).toString('hex');
    const create = key=>call('/api/open/v1/contents',null,'POST',{type:'post',title:tag+'api',content:tag},{'x-api-token':key});
    try {
      assert.equal((await settings({api_enable:'1',api_author_uid:String(owner.id),api_ip_whitelist:'',api_token:token1})).status,200);
      assert.equal((await create(token1)).status,403);
      assert.ok(!(await call('/api/admin/settings',superuser)).text.includes(token1));
      assert.equal((await settings({api_ip_whitelist:'127.0.0.1'})).status,200);
      const post=await create(token1);
      assert.equal(post.status,201);
      assert.equal(post.data.status,'pending');
      assert.equal((await call('/api/open/v1/contents/'+post.data.id,null,'DELETE',undefined,{'x-api-token':token1})).status,200);
      assert.equal((await settings({api_token:token2})).status,200);
      assert.equal((await create(token1)).status,401);
      assert.equal((await settings({api_enable:'0'})).status,200);
      assert.equal((await create(token2)).status,403);
    } finally {
      await sql('DELETE FROM settings WHERE skey IN (?)',[keys]);
      if(original.length) await sql('INSERT INTO settings(skey,svalue) VALUES ?',[original.map(r=>[r.skey,r.svalue])]);
      for(const row of await sql('SELECT id FROM contents WHERE title=? AND user_id=?',[tag+'api',owner.id]))posts.push(row.id);
    }
  });
  await t.test('验证码并发注册只能消费一次，重复注册无第二个账号', async () => {
    const email=tag+'signup@example.invalid';
    const code=String(randomInt(100000,1000000));
    await sql("INSERT INTO email_codes(email,code,purpose,expires_at) VALUES (?,?,'register',NOW()+INTERVAL 5 MINUTE)",[email,code]);
    try {
      const signup = suffix=>call('/api/auth/register',null,'POST',{username:tag+suffix,password:passwd(),email,code});
      const results=await Promise.all([signup('first'),signup('second')]);
      assert.equal(results.filter(r=>r.status===200).length,1);
      assert.ok(results.some(r=>[400,409].includes(r.status)));
      assert.equal((await sql('SELECT used FROM email_codes WHERE email=?',[email]))[0].used,1);
    } finally {
      for(const row of await sql('SELECT id FROM users WHERE email=?',[email])) ids.push(row.id);
      await sql('DELETE FROM email_codes WHERE email=?',[email]);
    }
  });
  await t.test('已到期的待审稿继续等待审核，通过后即时发布，强制下架禁止作者直接重提',async()=>{
    const item=await article('public','pending');
    await sql("UPDATE contents SET type='post',content=?,scheduled_at=NOW()-INTERVAL 1 MINUTE, published_at=NULL WHERE id=?",[tag,item.id]);
    const manage=(status,revision)=>call('/api/admin/contents/'+item.id,superuser,'PATCH',{status,revision});
    const approval=await manage('published',1);
    assert.equal(approval.data.status,'published');
    const first=approval.data.published_at;
    assert.ok(first);
    assert.equal((await manage('offline',2)).data.status,'offline');
    assert.equal((await call('/api/contents/'+item.id,owner,'PATCH',{title:tag,revision:3})).status,409);
    assert.equal((await manage('published',3)).status,409);
    assert.equal((await manage('relist',3)).data.published_at,first);
  });
  await t.test('已有投票并发只计一次，父稿转私密后禁止其他人投票',async()=>{
    const item=await article('public');
    const vote=(await sql('INSERT INTO votes(content_id,question) VALUES (?,?)',[item.id,tag])).insertId;
    try {
      const optionId=(await sql('INSERT INTO vote_options(vote_id,text) VALUES (?,?)',[vote,tag])).insertId;
      const cast=user=>call('/api/votes/'+vote,user,'POST',{optionId});
      assert.deepEqual((await Promise.all([cast(other),cast(other)])).map(r=>r.status).sort(),[200,409]);
      assert.equal((await sql('SELECT vote_count FROM vote_options WHERE id=?',[optionId]))[0].vote_count,1);
      await sql("UPDATE contents SET visibility='private' WHERE id=?",[item.id]);
      assert.equal((await cast(superuser)).status,404);
    } finally {
      await sql('DELETE FROM vote_records WHERE vote_id=?',[vote]);
      await sql('DELETE FROM vote_options WHERE vote_id=?',[vote]);
      await sql('DELETE FROM votes WHERE id=?',[vote]);
    }
  });
  await t.test('列表与搜索只取摘要，详情与开放接口保留正文', async () => {
    const item = await article('public');
    const needle = tag+'onlyInBody';
    await sql('UPDATE contents SET summary=?,content=? WHERE id=?',[tag,'<p>'+needle+'</p>',item.id]);
    for(const path of ['/api/contents?q='+needle, '/api/search?q='+needle]) {
      const result = await call(path);
      const rows = result.data.items || result.data.contents;
      assert.deepEqual(rows.map(r=>r.id),[item.id]);
      assert.equal(rows[0].summary,tag);
      assert.ok(!result.text.includes(needle+'</p>'));
      assert.equal(rows[0].content,'');
    }
    for(const prefix of ['/api/contents/','/api/open/v1/contents/']) {
      assert.ok((await call(prefix+item.id)).data.content.content.includes(needle));
    }
  });
  await t.test('首页首屏与原聚合的展示项相同，省略重复列表和正文', async () => {
    const full = (await call('/api/home')).data;
    const widgets = (await call('/api/home?view=widgets')).data;
    assert.deepEqual(Object.keys(widgets).sort(),['banners','hot','stats','tags','works']);
    assert.deepEqual(widgets.banners,full.banners);
    assert.deepEqual(widgets.tags,full.tags);
    assert.equal(widgets.stats.contents,full.stats.contents);
    for(const group of ['works','hot']) {
      assert.deepEqual(widgets[group],full[group].map(row=>({...row,content:''})));
      assert.ok(!widgets[group].some(r=>[priv.id,fans.id,pending.id].includes(r.id)));
    }
  });
  await t.test('历史同秒翻页、重访和权限收紧均不漏项或重复', async () => {
    const list = [];
    for(let i=0;i<7;i++) list.push((await article('public')).id);
    await sql('DELETE FROM view_history WHERE user_id=?',[other.id]);
    await sql('INSERT INTO view_history(user_id,content_id,viewed_at) VALUES ?', [list.map(id=>[other.id,id,'2026-01-01 12:00:00'])]);
    const page = cursor=>call('/api/me/list/history?limit=2&cursor='+encodeURIComponent(cursor || ''),other);
    assert.equal((await call('/api/me/list/history')).status,401);
    assert.equal((await page('invalid')).status,400);
    const first = (await page()).data;
    assert.deepEqual(first.items.map(r=>r.id),list.slice(-2).reverse());
    await sql("UPDATE contents SET visibility='private' WHERE id=?",[list[4]]);
    await sql('UPDATE view_history SET viewed_at=NOW() WHERE user_id=? AND content_id=?',[other.id,list[5]]);
    const second = (await page(first.nextCursor)).data;
    const third = (await page(second.nextCursor)).data;
    assert.deepEqual([...second.items,...third.items].map(r=>r.id),list.slice(0,4).reverse());
    assert.equal(third.nextCursor,null);
    assert.ok(Array.isArray((await call('/api/me/list/favorites',other)).data));
  });
  await t.test('媒体分页数量按筛选计算，容量按本人全部公开媒体统计', async () => {
    const kinds = ['image','video','image','image','audio'];
    await sql('INSERT INTO media_files(user_id,url,name,kind,size,storage_driver) VALUES ?',
      [kinds.map((kind,i)=>[superuser.id,tag+'file'+i,tag,kind,100,i===3?'chat':'local'])]);
    const page = (await call('/api/me/media?kind=image&pageSize=1&page=2',superuser)).data;
    assert.equal(page.list.length,1);
    assert.equal(page.total,2);
    assert.deepEqual(page.stats,{totalCount:3,totalSize:300,byKind:{image:2,video:1}});
    assert.equal((await call('/api/me/media?kind=video',superuser)).data.total,1);
  });
  await t.test('代改密码使旧会话失效，审计和列表无原值', async () => {
    const change = passwd();
    await sql("INSERT INTO realname_applications(user_id,real_name,id_no_enc,contact) VALUES (?,?,?,?)", [other.id, tag, change, tag]);
    try {
      assert.equal((await call('/api/admin/realname', reviewer)).status, 403);
      const response = await call('/api/admin/realname', superuser);
      assert.equal(response.status, 200);
      assert.ok(response.data.every(row => !('id_no_enc' in row) && !('contact' in row) && row.real_name !== tag));
      assert.ok(!response.text.includes(change));
    } finally { await sql('DELETE FROM realname_applications WHERE user_id=?', [other.id]); }
    assert.equal((await call('/api/admin/users/' + other.id, superuser, 'PATCH', { newPassword: change })).status, 200);
    const rows = await sql('SELECT * FROM audit_logs WHERE actor_id=? AND action=?', [superuser.id, 'user.update']);
    assert.equal(rows.length, 1);
    assert.ok(!JSON.stringify(rows).includes(change));
    assert.ok(JSON.stringify(rows).includes('newPassword'));
    await sql('INSERT INTO audit_logs(actor_id,action,detail) VALUES (?,?,?)', [superuser.id, 'user.update', JSON.stringify({ newPassword: change })]);
    const logs = await call('/api/admin/logs', superuser);
    assert.equal(logs.status, 200);
    assert.ok(!logs.text.includes(change));
    assert.equal((await call('/api/auth/me', other)).data, null);
  });
  await t.test('一次性重置链接并发消费与会话失效', async () => {
    const token = randomBytes(32).toString('hex');
    const digest = createHash('sha256').update(token).digest('hex');
    await sql('INSERT INTO password_resets(token,user_id,email,expires_at) VALUES (?,?,?,NOW()+INTERVAL 5 MINUTE)', [digest, owner.id, owner.email]);
    const reset = body => call('/api/auth/reset-link', null, 'POST', { token, ...body });
    assert.equal((await reset({ check: true })).status, 200);
    const passwords = [passwd(), passwd()];
    const results = await Promise.all(passwords.map(password => reset({ password })));
    assert.deepEqual(results.map(r => r.status).sort(), [200, 400]);
    const [row] = await sql('SELECT password,token_version FROM users WHERE id=?', [owner.id]);
    assert.equal(row.token_version, 1);
    assert.ok(await bcrypt.compare(passwords[results.findIndex(r => r.status === 200)], row.password));
    assert.equal((await call('/api/auth/me', owner)).data, null);
  });
  await t.test('管理员动态码覆盖前后台特权，同一步只通过一次', async () => {
    const secret = generateTotpSecret();
    await sql('INSERT INTO admin_2fa(user_id,secret,enabled) VALUES (?,?,1)', [superuser.id, secret]);
    assert.equal((await call('/api/admin/logs', superuser)).status, 428);
    assert.deepEqual((await call('/api/admin/profile', superuser)).data.permissions, []);
    assert.equal((await call('/api/contents', superuser, 'POST', { type: 'article', title: tag })).status, 403);
    assert.equal((await call('/api/admin/mail-test', superuser, 'POST', {})).status, 428);
    assert.equal((await call('/api/contents/' + priv.id, superuser)).status, 404);
    const code = totpAt(secret, currentTotpStep());
    const verify = () => call('/api/admin/2fa/verify', superuser, 'POST', { code });
    const results = await Promise.all([verify(), verify()]);
    const success = results.filter(r => r.status === 200);
    assert.equal(success.length, 1);
    assert.ok(results.some(r => [400, 409].includes(r.status)));
    superuser.cookie += '; ' + success[0].cookies.find(c => c.startsWith('isvrc_admin_2fa=')).split(';')[0];
    assert.equal((await call('/api/admin/logs', superuser)).status, 200);
    assert.equal((await call('/api/contents/' + priv.id, superuser)).status, 404);
    assert.equal((await call('/api/contents/' + priv.id + '?preview=1', superuser)).status, 200);
  });
  await t.test('真实上传和分段读取', async () => {
    const form = new FormData();
    const png = await sharp({ create: { width: 12, height: 12, channels: 3, background: 'green' } }).png().toBuffer();
    form.set('file', new File([png], tag + '.png', { type: 'image/png' }));
    const result = await call('/api/upload', superuser, 'POST', form);
    assert.equal(result.status, 201);
    upload = result.data.url;
    assert.ok(upload.startsWith('/uploads/'));
    const read = async () => {
      const r = await fetch(base + upload);
      assert.equal(r.status, 200);
      const buf = Buffer.from(await r.arrayBuffer());
      assert.equal((await sharp(buf).metadata()).width, 12);
      const part = await fetch(base + upload, { headers: { Range: 'bytes=1-6' } });
      assert.equal(part.status, 206);
      assert.ok(buf.subarray(1, 7).equals(Buffer.from(await part.arrayBuffer())));
      return buf;
    };
    const before = await read();
    assert.ok(scheduled);
    const held = await article('public','pending');
    const inactive = await article('public','scheduled');
    const removed = await article('public','scheduled');
    await sql('UPDATE contents SET deleted_at=NOW() WHERE id=?',[removed.id]);
    await sql('UPDATE contents SET scheduled_at=NOW()-INTERVAL 1 MINUTE WHERE id IN (?)',[[scheduled,held.id,inactive.id,removed.id]]);
    if (process.env.CMS_WAIT_RESTART === '1') {
      await sql("UPDATE contents SET scheduled_at=NOW()+INTERVAL 8 SECOND WHERE id=?",[scheduled]);
      console.log('等待宝塔重启');
      await delay(30000);
      assert.ok(before.equals(await read()));
    } else {
      for(let i=0;i<18;i++){
        if((await call('/api/contents/'+scheduled)).status===200) break;
        await delay(1000);
      }
    }
    assert.equal((await call('/api/contents/'+scheduled)).status,200);
    for (const item of [held,inactive,removed]) assert.equal((await call('/api/contents/'+item.id)).status,404);
    const states = await sql('SELECT status FROM contents WHERE id IN (?) ORDER BY id',[[held.id,inactive.id,removed.id]]);
    assert.deepEqual(states.map(r=>r.status),['pending','pending','scheduled']);
    const logs = await sql("SELECT id FROM audit_logs WHERE target_id=? AND action='content.scheduled_publish'",[scheduled]);
    assert.equal(logs.length,1);
  });
});
