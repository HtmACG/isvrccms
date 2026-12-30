// 对同一个已运行的宝塔站点做冷启动与路由切换对照。无表单写入。
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
  const weak = process.argv.includes('--weak');
  for (const width of weak ? [390] : [1366,820,390]) {
    const page = await browser.newPage({
      baseURL:'http://127.0.0.1:4300', viewport:{width,height:width===390?844:900},
      isMobile:width<1024, hasTouch:width<1024, reducedMotion:'reduce'
    });
    if(weak) {
      const cdp=await page.context().newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions',{
        offline:false, latency:150, downloadThroughput:200000, uploadThroughput:95000
      });
      await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
    }
    await page.addInitScript(()=>localStorage.setItem('isvrc_agreement_v1','1'));
    const scripts=[], paths=[], errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{
      if(r.request().resourceType()==='script') scripts.push(r.text());
      if(['document','fetch'].includes(r.request().resourceType())) paths.push(new URL(r.url()).pathname);
    });
    await page.goto('/',{waitUntil:'networkidle',timeout:90000});
    await page.locator('.feed-list .post-card').first().waitFor();
    const metrics=await page.evaluate(async()=>{
      await document.fonts.ready;
      await Promise.all([...document.images].filter(i=>i.width && i.getBoundingClientRect().top<innerHeight).map(i=>i.decode()));
      const entries=performance.getEntriesByType('resource').filter(r=>r.initiatorType==='script');
      return {files:entries.length,bytes:entries.reduce((total,r)=>total+r.decodedBodySize,0),
        banners:[...document.querySelectorAll('.banner-grid img')].filter(img=>img.currentSrc).length};
    });
    const code=(await Promise.all(scripts)).join('\n');
    const eager=['头像裁切预览','/me/list/reports','/chat/conversations'].filter(t=>code.includes(t));
    const shell=await page.evaluateHandle(()=>[document.querySelector('header'),document.querySelector('footer')]);
    if(width===1366) {
      for(const path of ['/articles','/explore','/']) {
        await page.locator('header a[href="'+path+'"]:visible').first().click({timeout:5000});
        await page.waitForURL(url=>url.pathname===path);
        await page.waitForLoadState('networkidle');
        assert.ok(await page.evaluate(([h,f])=>h?.isConnected && f?.isConnected,shell));
      }
    }
    console.log(width,{...metrics,eager,auth:paths.filter(p=>p==='/api/auth/me').length});
    assert.deepEqual(errors,[]);
    assert.equal(paths.filter(p=>p==='/api/auth/me').length,1);
    assert.ok(!paths.includes('/api/common/init'));
    if(!process.argv.includes('--baseline')) {
      assert.deepEqual(eager,[]);
      assert.equal(metrics.banners,width<768?1:3);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    await page.close();
  }
} finally {await browser.close()}
