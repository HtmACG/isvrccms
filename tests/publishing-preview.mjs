// 仅限宝塔本机示例站。使用临时作者和站内测试素材，写入与清理限定在本轮账号。
import assert from 'node:assert/strict';
import { withProfile } from './profile-preview.mjs';

const paths = { post: '/publish/post', article: '/article-publish', work: '/work-publish', video: '/publish/video' };
const file = i => 'public/brand/demo/scenes/' + i + '.webp';
const video = '/brand/demo/scenes/0.mp4';
const title = p => p.getByPlaceholder('请输入标题（必填）');
const body = p => p.getByRole('textbox', { name: '正文' });
const button = (p, name) => (name === '发布' ? p.locator('.publish-editor aside') : p).getByRole('button', { name, exact: true });
const tags = p => p.locator('#post-tags');
const images = p => p.locator('.publish-editor input[type=file][multiple]').last();
const waitWrite = (p, id) => p.waitForResponse(r => r.request().method() === (id ? 'PATCH' : 'POST')
  && new URL(r.url()).pathname === '/api/contents' + (id ? '/' + id : ''));
async function submit(p, name, id) {
  const response = waitWrite(p, id);
  await button(p, name).click();
  const res = await response;
  const json = await res.json();
  assert.ok(res.ok(), json.message);
  return json.data;
}
await withProfile(async ({ pageFor, query, uid, owner, request, guest, headers, contentIds }) => {
  const errors = [];
  const open = async path => {
    const p = await pageFor(390,844);
    p.on('pageerror', e => errors.push(e.message));
    await p.goto(path);
    await title(p).waitFor();
    if (path.includes('?id=')) await p.getByRole('heading', { name: '编辑内容' }).waitFor();
    return p;
  };
  await query("UPDATE users SET role='creator' WHERE id=?", [uid]);
  const existing = (await query('SELECT name FROM tags WHERE CHAR_LENGTH(name)<=4 ORDER BY id LIMIT 9')).map(t => t.name);
  assert.equal(existing.length, 9, '需要至少 9 个示例标签');
  const source = contentIds[1];
  await query("UPDATE contents SET status='draft' WHERE id=? AND user_id=?", [source,owner]);
  const other = '/api/contents/' + source;
  for (const ctx of [guest,request]) {
    assert.equal((await ctx.get(other)).status(),404);
    assert.ok([401,403,404].includes((await ctx.patch(other,{ headers, data:{title:'拒绝修改',revision:1} })).status()));
  }
  console.log('访客和其他作者均不能读取或修改草稿');
  const privatePost = async p => {
    await p.getByRole('combobox', { name: '可见范围' }).click();
    await p.getByRole('option', { name: '仅自己' }).click();
  };
  const rows = () => query('SELECT id,type,revision,status,title,view_count,updated_at FROM contents WHERE user_id=? ORDER BY id',[uid]);
  try {
    assert.equal((await query("SELECT 1 FROM settings WHERE skey='imagebed_enable' AND svalue IN ('1','true','on')")).length,0,'测试只能使用本地上传');
    for (const [type,path] of Object.entries(paths)) {
      const name = '海边的日落 · ' + type;
      const p = await open(path);
      await title(p).fill(name);
      await privatePost(p);
      if (type === 'article' || type === 'post') await body(p).fill('日落时，帆船刚好驶入画面。');
      if (type === 'article') {
        await p.locator('aside input[type=file]').setInputFiles(file(3));
        await p.locator('aside img').waitFor();
      }
      if (type === 'work') {
        let nth = 0;
        await p.route('**/api/upload', r => ++nth === 2 ? r.fulfill({status:503,json:{ message:'模拟上传中断' }}) : r.continue());
        await images(p).setInputFiles([file(1),file(2)]);
        await p.getByText(/2.webp：模拟上传中断/).waitFor();
        const thumbs = p.locator('.publish-editor img');
        assert.equal(await thumbs.count(),1);
        const first = await thumbs.first().getAttribute('src');
        await images(p).setInputFiles(file(2));
        await thumbs.nth(1).waitFor();
        assert.equal(await thumbs.first().getAttribute('src'),first);
        assert.notEqual(await thumbs.nth(1).getAttribute('src'),first);
        assert.equal(nth,3);
        assert.equal(await p.getByText(/模拟上传中断/).count(),0);
      }
      if (type === 'video') {
        await button(p,'发布').click();
        const input = p.getByLabel('视频地址');
        assert.ok(await input.evaluate(e => e === document.activeElement));
        await input.pressSequentially(video);
        assert.equal(await input.inputValue(),video);
      }
      if (type === 'post') {
        await tags(p).fill(existing.join('，'));
        await button(p,'保存草稿').click();
        await p.getByText('最多填写 8 个不同标签').waitFor();
        assert.equal(await tags(p).inputValue(),existing.join('，'));
        assert.equal((await rows()).length,0);
        await tags(p).fill(' ' + existing[0] + ' ，' + existing.slice(0,8).join(','));
      }
      const draft = await submit(p,'保存草稿');
      await p.waitForURL('**/content');
      await p.close();
      assert.equal(draft.type,type);
      assert.equal(draft.visibility,'private');
      assert.equal(draft.status,'draft');
      const initial = await rows();
      const url = path+'?id='+draft.id;
      const edit = await open(url);
      assert.deepEqual(await rows(),initial);
      assert.equal(await title(edit).inputValue(), name);
      if (type === 'post') assert.deepEqual(new Set((await tags(edit).inputValue()).split(',')),new Set(existing.slice(0,8)));
      if (type === 'video') assert.equal(await edit.getByLabel('视频地址').inputValue(),video);
      if (type === 'work') assert.deepEqual(await edit.locator('.publish-editor img').evaluateAll(els=>els.map(e=>e.getAttribute('src'))),draft.images);
      if (type === 'article') assert.equal(await edit.locator('aside img').getAttribute('src'),draft.cover);
      await title(edit).fill(name+' · 改');
      if (type === 'article' || type === 'work') {
        await edit.route('**/api/contents/'+draft.id,r=>r.fulfill({status:503,json:{message:'保存暂时不可用'}}),{times:1});
        await button(edit,'保存草稿').click();
        await edit.getByText('保存暂时不可用').waitFor();
        assert.equal(await title(edit).inputValue(),name+' · 改');
        if (type === 'article') {
          assert.match(await body(edit).innerText(), /帆船/);
          assert.equal(await edit.locator('aside img').getAttribute('src'), draft.cover);
        } else assert.equal(await edit.locator('.publish-editor img').count(),2);
        assert.deepEqual(await rows(),initial);
      }
      if (type === 'post') {
        const another = await open(url);
        await title(another).fill('另一个标签页的修改');
        const count = [];
        edit.on('request',r=>{ if (r.method()==='PATCH') count.push(r.url()); });
        const saving = waitWrite(edit,draft.id);
        await button(edit,'保存草稿').evaluate(e=>{e.click();e.click();});
        const response = await saving;
        assert.ok(response.ok(), [response.status(), (await response.json()).message, count.length].join(" "));
        await edit.waitForURL('**/content');
        assert.equal(count.length,1);
        const conflict = waitWrite(another,draft.id);
        await button(another,'保存草稿').click();
        assert.equal((await conflict).status(),409);
        assert.equal(await title(another).inputValue(),'另一个标签页的修改');
        assert.equal((await rows()).at(-1).title,name+' · 改');
        await another.close();
        await edit.goto(url);
        await edit.getByRole('heading',{name:'编辑内容'}).waitFor();
      }
      const result = await submit(edit,'保存修改',draft.id);
      assert.equal(result.id,draft.id);
      assert.equal(result.title,name+' · 改');
      assert.ok(['published','pending'].includes(result.status));
      const target = type === 'article' ? '/article/'+result.slug : (type === 'post' ? '/detail/' : '/'+type+'/')+draft.id;
      await edit.waitForURL(u=>u.pathname===(result.status==='published'?target:'/content'));
      const records = await rows();
      assert.equal(records.length,initial.length);
      assert.equal(records.at(-1).status,result.status);
      assert.equal(records.at(-1).revision,type==='post'?3:2);
      await edit.close();
      console.log(type, '保存、重开、修改、提交和跳转通过',result.status);
    }
    const page = await open(paths.post);
    await button(page,'视频').click();
    await title(page).fill('从帖子切换到视频');
    await page.getByLabel('视频地址').fill(video);
    const back = page.locator('.publish-editor a[href="/content"]');
    await back.click();
    await button(page,'取消').click();
    await back.click();
    const save = await submit(page,'存草稿并离开');
    await page.waitForURL('**/content');
    assert.equal(save.type,'video');
    assert.equal(save.video_url,video);
    await page.goto(paths.post);
    await button(page,'视频').click();
    await privatePost(page);
    await title(page).fill('只有标题和视频也能投稿');
    await page.getByLabel('视频地址').fill(video);
    const item = await submit(page,'发布');
    assert.equal(item.type,'video');
    assert.equal(item.video_url,video);
    await page.close();
    const clip = await open(paths.video);
    await clip.locator('input[accept="video/*"]').setInputFiles('public/brand/demo/scenes/0.mp4');
    await clip.waitForFunction(() => document.querySelector('[aria-label="视频地址"]')?.value.startsWith('/uploads/'));
    const address = await clip.getByLabel('视频地址').inputValue();
    await clip.getByLabel('视频地址').fill('');
    assert.equal(await clip.getByLabel('视频地址').inputValue(), '');
    await clip.getByLabel('视频地址').fill(address);
    const incomplete = await submit(clip,'保存草稿');
    assert.equal(incomplete.video_url,address);
    assert.equal(incomplete.status,'draft');
    await clip.close();
    assert.deepEqual(errors,[]);
    console.log('切换类型、取消离开、存草稿并离开及视频投稿通过');
  } finally {
    await query('DELETE ct FROM content_tags ct JOIN contents c ON c.id=ct.content_id WHERE c.user_id=?',[uid]);
    await query('DELETE FROM contents WHERE user_id=?',[uid]);
    for (const {url} of await query('SELECT url FROM media_files WHERE user_id=?',[uid])) {
      const res = await request.delete('/api/me/media',{headers,data:{url}});
      assert.ok(res.ok(), '测试附件清理失败');
    }
  }
});
