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
  assert.equal(base, 'http://127.0.0.1:4300');
  assert.equal(DB_HOST, '127.0.0.1');
  assert.equal(DB_NAME, 'isvrcms');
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
        await unlink('public' + upload).catch(e => { if (e.code !== 'ENOENT') throw e; });
      }
      if (ids.length) {
        for (const table of ['password_resets', 'admin_2fa', 'notifications', 'view_history', 'media_files']) {
          await sql('DELETE FROM ' + table + ' WHERE user_id IN (?)', [ids]);
        }
        await sql('DELETE FROM audit_logs WHERE actor_id IN (?)', [ids]);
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
    assert.equal((await call('/api/contents/' + pub.id, owner, 'PATCH', { visibility: 'private' })).status, 200);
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
    assert.equal((await call(path, reviewer, 'PATCH', { status: 'rejected' })).status, 200);
    await sql('UPDATE admin_roles SET permissions=? WHERE id=?', [JSON.stringify(['content:edit', 'message:view']), role]);
    assert.equal((await call('/api/admin/messages', reviewer)).status, 200);
    const [audit] = await sql("SELECT COUNT(*) AS n FROM audit_logs WHERE actor_id=? AND action='messages.read'", [reviewer.id]);
    assert.equal(audit.n, 1);
    assert.equal((await call(path, reviewer, 'PATCH', { status: 'published' })).status, 403);
    assert.equal((await call(path, reviewer, 'PATCH', { is_featured: 1 })).status, 200);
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
    assert.equal((await call('/api/contents/' + priv.id, superuser)).status, 200);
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
    if (process.env.CMS_WAIT_RESTART === '1') {
      console.log('等待宝塔重启');
      await delay(25000);
      assert.ok(before.equals(await read()));
    }
  });
});
