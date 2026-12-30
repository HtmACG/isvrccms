// 针对本机宝塔站点和 seed-preview 样例。仅浏览，不提交表单。
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const errors = [];
const baseURL = 'http://127.0.0.1:4300';
const p = await browser.newPage({ baseURL, viewport: {width:390, height:844}, isMobile:true, hasTouch:true, reducedMotion:'reduce' });
p.setDefaultTimeout(6000);
p.on('pageerror', error => errors.push(error.message));
await p.addInitScript(() => localStorage.setItem('isvrc_agreement_v1', '1'));
const $ = selector => p.locator(selector).first();
const noOverflow = async () => assert.ok(await p.evaluate(() =>
  document.body.scrollWidth <= innerWidth && document.documentElement.scrollWidth <= innerWidth &&
  document.querySelector('header').getBoundingClientRect().right <= innerWidth
), '页面超出视口 ' + p.viewportSize().width);
const checkStrip = async () => {
  const rail = $('.board-strip');
  await p.waitForFunction(() => {
    const el = document.querySelector('.board-strip');
    return el && el.getBoundingClientRect().width > 0;
  });
  const metrics = await rail.evaluate(el => {
    const {left,right} = el.getBoundingClientRect();
    return Array.from(el.querySelectorAll('button')).map(button => {
      const r = button.getBoundingClientRect();
      return { left: r.left-left, right: right-r.right, height:r.height,
        textFits: [...button.querySelectorAll('span')].every(s=>s.scrollWidth<=s.clientWidth) };
    }).filter(x=>x.left < el.clientWidth - 1 && x.right < el.clientWidth - 1);
  });
  const width = p.viewportSize().width;
  const slots = width < 460 ? 3 : width < 580 ? 4 : width < 700 ? 5 : 6;
  assert.equal(metrics.length, slots, JSON.stringify(metrics));
  assert.ok(metrics.every(x=>x.textFits && x.height>=44),JSON.stringify(metrics));
  assert.ok(metrics[0].left>=7 && metrics.at(-1).right>=7);
};
try {
  await p.goto('/?board=demo-board-4');
  await $('.board-info h2').waitFor();
  assert.equal(await $('.board-info h2').innerText(), '站务公告');
  await $('.feed-list img[src="/brand/empty.png"]').waitFor();
  for (const width of [320,360,375,390,412,430,480,600,740,767,768,820,844,1024,1100,1440]) {
    await p.setViewportSize({width,height:width===844 ? 390 : 844});
    await p.waitForFunction(mobile => !!document.querySelector('.mobile-nav') === mobile, width < 768);
    await noOverflow();
    if (width < 768) {
      await checkStrip();
      const login = p.locator('header').getByRole('button', { name: '登录', exact: true });
      assert.ok(await login.evaluate(button => {
        const style = getComputedStyle(button);
        const { x, y, width, height, right } = button.getBoundingClientRect();
        const touchable = [-21.5, 21.5].every(offset =>
          button.contains(document.elementFromPoint(x + width / 2, y + height / 2 + offset)));
        return parseFloat(style.borderWidth) > 0 && style.borderColor !== style.backgroundColor &&
          width >= 44 && right <= innerWidth && touchable;
      }), `登录按钮缺少描边或触控范围不足（${width}px）`);
    }
    const title = await $('.board-info h2').boundingBox();
    assert.ok(title.width >= 59 && title.height < 30);
    assert.ok((await $('.board-exit').boundingBox()).width >= 44);
    assert.ok((await $('.site-brand span').boundingBox()).width > 58);
  }
  await p.setViewportSize({width:390,height:844});
  await $('.mobile-nav').waitFor();
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:32,bottom:24,left:12,right:12,topMax:32,bottomMax:24,leftMax:12,rightMax:12}});
  await p.waitForFunction(() => getComputedStyle(document.querySelector('header')).paddingTop === '32px');
  assert.equal(await $('header').evaluate(el=>getComputedStyle(el).paddingTop),'32px');
  assert.equal(await $('.mobile-nav').evaluate(el=>getComputedStyle(el).paddingBottom),'24px');
  assert.ok((await $('.board-info').boundingBox()).x >= 22);
  assert.ok((await $('.board-subscribe').boundingBox()).height >= 44);
  assert.ok((await $('.mobile-nav button').boundingBox()).height >= 44);
  await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{}});
  await $('.board-exit').tap();
  await $('.post-card').waitFor();
  const drag = async (el,dx,dy) => {
    // 等抽屉入场或回弹完成后再取坐标，避免在前一帧位置落指。
    await $(el).evaluate(async node => {
      const parent = node.closest('[role=dialog]');
      if (parent) await Promise.all(parent.getAnimations().map(a=>a.finished));
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    });
    const {x,y,width,height} = await $(el).boundingBox();
    const point = t => ({x:x+width/2+dx*t,y:y+height/2+dy*t});
    for (const t of [0,.25,.5,.75,1]) {
      await cdp.send('Input.dispatchTouchEvent',{type:t===0?'touchStart':'touchMove',touchPoints:[point(t)]});
    }
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  };
  await checkStrip();
  await drag('.board-strip', -132, 2);
  await p.waitForFunction(()=>document.querySelector('.board-strip').scrollLeft>50);
  await p.waitForTimeout(700);
  await checkStrip();
  await drag('.banner-grid > div', -110, 4);
  await $('.banner-dots button:nth-child(2)[aria-pressed=true]').waitFor();
  assert.equal(new URL(p.url()).pathname, '/');
  await drag('.banner-grid > div', -47, -76);
  assert.ok(await $('.banner-dots button:nth-child(2)[aria-pressed=true]').count());
  await $('.post-card button[aria-label=更多]').tap();
  const grip = '[role=dialog] .touch-none';
  await $(grip).waitFor();
  await drag(grip, 0, 20);
  await p.waitForFunction(() => {
    const panel = document.querySelector('[role=dialog]');
    return panel && !panel.style.transform && Math.abs(panel.getBoundingClientRect().bottom-innerHeight)<1;
  });
  assert.ok(await $(grip).isVisible());
  await drag(grip, 0, 90);
  await $(grip).waitFor({state:'hidden'});
  await $('.post-actions button:last-child').tap();
  await $(grip).waitFor();
  await p.keyboard.press('Escape');
  await $(grip).waitFor({state:'hidden'});
  await p.getByRole('button',{name:'加载更多'}).tap();
  await $('.feed-list article:nth-of-type(12)').waitFor();
  const cards = p.locator('.feed-list article');
  // 第三页可能是尾页，也可能还有更多内容。
  if (await cards.count() === 20) {
    const [response] = await Promise.all([
      p.waitForResponse(r => r.url().includes('/api/contents?') && new URL(r.url()).searchParams.get('page') === '3'),
      p.getByRole('button',{name:'加载更多'}).tap(),
    ]);
    const { data } = await response.json();
    const count = Math.min(30, data.pagination.total);
    await $('.feed-list article:nth-of-type(' + count + ')').waitFor();
    assert.equal(await cards.count(), count);
    assert.equal(new Set(data.items.map(item => item.id)).size, count - 20);
    const title = $('.post-card h2');
    for (const width of [320, 390, 430]) {
      await p.setViewportSize({width,height:844});
      await noOverflow();
      assert.ok(await title.evaluate(el => el.innerText.length >= 40 &&
        el.clientHeight >= 2 * parseFloat(getComputedStyle(el).lineHeight) &&
        (innerWidth !== 390 || el.clientHeight === 2 * parseFloat(getComputedStyle(el).lineHeight)) &&
        el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1
      ), '长标题必须完整换行');
    }
    await p.setViewportSize({width:390,height:844});
  } else {
    assert.equal(await cards.count(), 12);
  }
  const post = await $('.post-card h2').evaluate(h => h.closest('a').pathname);
  await p.goto(post);
  await $('button[aria-label="预览配图 3"] img').waitFor();
  const photos = p.locator('button[aria-label^="预览配图"] img');
  assert.equal(await photos.count(), 3);
  for (const photo of await photos.all()) {
    await photo.scrollIntoViewIfNeeded();
    assert.ok(await photo.evaluate(async img => {
      await img.decode();
      const rect = img.getBoundingClientRect();
      return rect.width > 0 && rect.width <= innerWidth &&
        Math.abs(rect.height - rect.width * img.naturalHeight / img.naturalWidth) < 1 &&
        !img.srcset.includes('fit=cover');
    }), '帖子详情配图应完整显示原始比例');
  }
  await $('button[aria-label="预览配图 1"]').tap();
  await $('[aria-label="图片预览"]').waitFor();
  await drag('[aria-label="图片预览"] > div:nth-child(2)', -106, 3);
  await p.getByText('2 / 3',{exact:true}).waitFor();
  await $('button[aria-label="关闭预览"]').tap();
  await p.goto('/');
  await $('.post-actions [aria-label="评论"]').tap();
  await p.waitForFunction(() => {
    const box=document.querySelector('#comments')?.getBoundingClientRect();
    return box && box.top >= 0 && box.top < innerHeight - 100;
  });
  const sorting = $('#comments .seg-tabs');
  await sorting.scrollIntoViewIfNeeded();
  assert.ok((await sorting.boundingBox()).height <= 32);
  for (const label of ['按时间', '按热度']) {
    const tab = sorting.getByRole('button', { name: label });
    const rect = await tab.boundingBox();
    await p.touchscreen.tap(rect.x + rect.width/2, rect.y + rect.height/2 + 20);
    await sorting.getByRole('button', { name: label, pressed: true }).waitFor();
  }
  await p.route('**/api/boards',async route => {
    const response = await route.fetch();
    const json = await response.json();
    const board = json.data.find(b=>b.slug==='demo-board-4');
    board.name = '示例板块名称'.repeat(8);
    board.description = 'abcdefghijklmnopqrstuvwxyz'.repeat(8);
    await route.fulfill({response,json});
  });
  await p.setViewportSize({width:320,height:640});
  await p.goto('/?board=demo-board-4');
  await $('.board-info h2').waitFor();
  await noOverflow();
  assert.ok((await $('.board-info h2').boundingBox()).height < 30);
  assert.ok(await $('.board-about').evaluate(el=>el.scrollWidth<=el.clientWidth));
  for (const [url,selector] of [['/explore','.gallery-item'],['/articles','.article-channel article'],['/search','main input']]) {
    await p.goto(url);
    await $(selector).waitFor();
    await noOverflow();
  }
  // 首页默认列表已服务端预取，切换热门筛选以实际触发浏览器请求与 503 重试。
  await p.route('**/api/contents?*',route => route.fulfill({
    status:503, contentType:'application/json', body:JSON.stringify({code:503,message:'测试错误'})
  }),{ times:1 });
  await p.goto('/?sort=hot');
  await $('.feed-list [role=alert] button').tap();
  await $('.post-actions').waitFor();
  await noOverflow();
  await p.route('**/api/auth/me',route => route.fulfill({json:{
    code:200, message:'ok', data:{id:97, nickname:'模拟访问者',role:'user',status:1}
  }}));
  await p.reload();
  await $('.quick-post input').waitFor();
  await $('.quick-post input').focus();
  await $('.mobile-nav').waitFor({state:'hidden'});
  await $('.quick-post input').blur();
  await $('.mobile-nav button').tap();
  await p.getByRole('dialog',{name:'发布内容'}).waitFor();
  await p.setViewportSize({width:820,height:1180});
  await p.locator('[role=dialog]').waitFor({state:'hidden'});
  assert.deepEqual(errors,[]);
  console.log('移动端验收通过，覆盖 16 档视口、板块及长文案、轮播、抽屉、分享、分页、图文、文章、搜索');
} finally {
  await browser.close();
}
