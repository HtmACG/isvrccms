// Requires the same isolated panel project and disposable schema as lifecycle-fixture.
import assert from 'node:assert/strict';
import {randomBytes, randomInt} from 'node:crypto';
import {withSite} from './lifecycle-fixture.mjs';

await withSite(async ({guest,admin,fan,writer,sql,seed,prefix,baseURL})=>{
  const {call}=guest;
  const tag=(await sql("INSERT INTO tags(name,slug) VALUES (?,?)",['山海随笔',prefix])).insertId;
  const category=(await sql("INSERT INTO categories(kind,name,slug) VALUES ('post',?,?)",['旅行手记',prefix])).insertId;
  const email=prefix+'@example.invalid';
  try {
    const item=await seed('article','published','远行记录'+prefix,{category_id:category});
    const post=await seed('post','published','海岸散步'+prefix,{category_id:category});
    const work=await seed('work','published','山间日落'+prefix);
    const video=await seed('video','published','一夜微风'+prefix);
    const draft=await seed('article','draft','未发布'+prefix);
    await sql('INSERT INTO content_tags(content_id,tag_id) VALUES (?,?)',[item.id,tag]);
    const path='/article/'+item.slug;
    const read=async url=>{
      const res=await call(url);
      assert.equal(res.status,200,url);
      return res.text;
    };
    for (const [route,expected] of [['/',item],['/articles',item],['/category/'+prefix,post],['/tag/'+tag,item],['/explore',work],['/videos',video]]) {
      const markup=(await read(route)).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
      assert.ok(markup.includes(expected.title),route+' 访客直达应有实际标题');
    }
    const html=await read(path);
    const body=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
    assert.ok(body.includes(item.content),'原始 HTML 应有正文');
    assert.ok(body.includes('href="'+baseURL+path+'"'));
    assert.match(body,/property="article:published_time"/);
    const data=JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1])['@graph'];
    assert.equal(data[0].headline,item.title);
    assert.equal(data[0].author.name,'山海画室');
    assert.equal(data[0].articleSection,'旅行手记');
    assert.ok(data[0].keywords.includes('山海随笔') && data[0].dateModified && data[0].image);
    assert.equal(data[1]['@type'],'BreadcrumbList');
    const user=(await sql('SELECT fur_id FROM users WHERE id=?',[writer.id]))[0];
    for (const [route,title] of [['/', ''],['/articles','文章'],['/explore','图文'],['/videos','视频'],['/category/'+prefix,'旅行手记'],['/tag/'+tag,'山海随笔'],['/furid/'+user.fur_id,'山海画室'],['/search?q=sea','sea']]) {
      const text=await read(route);
      assert.ok(text.match(/<title>(.*?)<\/title>/)?.[1].includes(title),route);
      for(const key of ['og:title','og:image','name="description"','name="keywords"','rel="canonical"','application/ld+json']) assert.ok(text.includes(key),route+' '+key);
    }
    for (const route of ['/login','/chat','/settings','/search?q=sea',path+'?preview=1','/article/'+draft.slug]) {
      const text=await read(route);
      assert.match(text,/name="robots" content="noindex/);
      assert.ok(!text.includes(draft.title));
    }
    assert.ok((await read('/articles?page=2&ref=demo')).includes('href="'+baseURL+'/articles?page=2"'));
    const sitemap=await read('/sitemap.xml');
    assert.ok(sitemap.includes(path) && !sitemap.includes(draft.slug) && !sitemap.includes('/search'));
    assert.ok((await read('/robots.txt')).includes(baseURL+'/sitemap.xml'));
    await sql("UPDATE contents SET visibility='private' WHERE id=?",[item.id]);
    const hidden=await read(path);
    assert.ok(!hidden.includes(item.title) && !hidden.includes(item.content));
    assert.ok(!(await read('/sitemap.xml')).includes(path));
    console.log('公开 HTML、分享、结构化数据、可见性变更、站点地图、检索与私有页通过');
    const code=String(randomInt(100000,1000000));
    await sql("INSERT INTO email_codes(email,code,purpose,expires_at) VALUES (?,?,'register',NOW()+INTERVAL 5 MINUTE)",[email,code]);
    const registration=await call('/api/auth/register','POST',{username:prefix,password:randomBytes(10).toString('hex')+'Aa!2',email,code});
    assert.equal(registration.status,200);
    assert.equal((await call('/api/auth/me')).data.username,prefix);
    assert.equal((await call('/api/auth/logout','POST',{})).status,200);
    for(const url of ['authorize','authorize?mode=bind','callback','callback?code=fixture&state=fixture']) {
      assert.equal((await call('/api/auth/oauth/qq/'+url)).status,302);
      assert.equal((await call('/api/auth/me')).data,null);
    }
    console.log('注册、会话、退出、QQ 未配置/取消/缺少绑定会话和状态错误通过');
    for (const u of [writer,fan,guest]) {
      const info=await u.call('/api/common/init');
      assert.equal(info.data.user?.id,u.id);
      assert.ok(!/oauth_qq_appkey|mail_smtp_pass|api_token/.test(info.text));
    }
    const stats=(await admin.call('/api/admin/cache')).data;
    assert.ok(stats.counters.hitRate>=0 && stats.counters.hitRate<=1);
    console.log('初始化身份隔离及缓存指标通过',stats.redis.status,stats.counters);
  } finally {
    await sql('DELETE FROM email_codes WHERE email=?',[email]);
    await sql('DELETE FROM users WHERE email=? AND username=?',[email,prefix]);
    await sql('DELETE FROM content_tags WHERE tag_id=?',[tag]);
    await sql('DELETE FROM tags WHERE id=?',[tag]);
    await sql('DELETE FROM categories WHERE id=?',[category]);
  }
});
