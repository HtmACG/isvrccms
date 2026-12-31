import test from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK_CONFIG_VERSION, BLOCK_WIDGETS, DEFAULT_BLOCKS, parseBlockConfig } from '../src/lib/blocks.ts';

test('活跃用户小工具已注册并加入文章、文章详情与论坛默认侧栏', () => {
  const meta = BLOCK_WIDGETS.find((w) => w.type === 'active-users');
  assert.ok(meta);
  assert.equal(meta.label, '活跃用户');
  assert.equal(meta.defaultTitle, '活跃用户');
  assert.ok(meta.regions.includes('side'));
  assert.equal(meta.limit?.def, 8);
  for (const page of ['home', 'articles', 'article']) {
    const block = DEFAULT_BLOCKS[page].side.find((b) => b.type === 'active-users');
    assert.ok(block, page + ' 默认布局缺少活跃用户');
    assert.equal(block.enabled, true);
  }
});

test('旧版已保存布局自动补齐新小工具，新版本保存后尊重管理员移除', () => {
  const saved = {
    home: { main: [], side: [{ id: 'home-random', type: 'random', enabled: true, limit: 5 }] },
    articles: { main: [], side: [{ id: 'articles-search', type: 'search', enabled: true }] },
    article: { main: [], side: [{ id: 'article-toc', type: 'toc', enabled: true }] },
  };
  const upgraded = parseBlockConfig(JSON.stringify(saved));
  for (const page of ['home', 'articles', 'article']) {
    assert.equal(upgraded[page].side.filter((b) => b.type === 'active-users').length, 1, page);
  }
  const current = parseBlockConfig(JSON.stringify({ _v: BLOCK_CONFIG_VERSION, ...saved }));
  for (const page of ['home', 'articles', 'article']) {
    assert.equal(current[page].side.some((b) => b.type === 'active-users'), false, page);
  }
});

test('已保存布局不重复补齐活跃用户小工具', () => {
  const saved = {
    _v: 1,
    articles: { main: [], side: [{ id: 'articles-active-users', type: 'active-users', enabled: false, limit: 5 }] },
  };
  const config = parseBlockConfig(JSON.stringify(saved));
  assert.equal(config.articles.side.filter((b) => b.type === 'active-users').length, 1);
  assert.equal(config.articles.side[0].enabled, false);
});