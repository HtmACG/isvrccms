// 读取本机演示站，检查新增数据是否能从频道实际打开。
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage({
    baseURL: 'http://127.0.0.1:4300', viewport: { width: 320, height: 640 },
    isMobile: true, hasTouch: true, reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(12000);
  await page.addInitScript(() => localStorage.setItem('isvrc_agreement_v1', '1'));
  await page.goto('/');
  const menu = page.getByRole('button', {name:'打开菜单'});
  await menu.tap();
  const theme = page.getByRole('switch', {name:'夜间模式'});
  await theme.tap();
  await page.waitForFunction(() => document.documentElement.classList.contains('dark'));
  await page.reload();
  await menu.tap();
  assert.equal(await theme.getAttribute('aria-checked'), 'true');
  await theme.tap();
  await page.waitForFunction(() => !document.documentElement.classList.contains('dark'));
  await page.goto('/videos');
  const videos = page.locator('main a[href^="/video/"]');
  await videos.nth(7).waitFor();
  for (const name of ['创作讨论', '随笔', '提问', '经验分享']) {
    const [result] = await Promise.all([
      page.waitForResponse(r => r.url().includes('/api/contents?') && new URL(r.url()).searchParams.has('category')),
      page.getByRole('button', { name, exact: true }).tap(),
    ]);
    const { data } = await result.json();
    assert.equal(data.items.length, 2, name);
    assert.ok(data.items.every(item => item.type === 'video'));
    await videos.first().waitFor();
    assert.equal(await videos.count(), 2);
  }
  await page.goto(await videos.first().getAttribute('href'));
  const player = page.locator('video').first();
  await player.waitFor();
  await player.evaluate(video => { video.muted = true; return video.play(); });
  await page.waitForFunction(() => document.querySelector('video')?.currentTime > 0.7);
  console.log('主题切换与刷新、视频频道、四个分类、播放进度通过');
} finally {
  await browser.close();
}
