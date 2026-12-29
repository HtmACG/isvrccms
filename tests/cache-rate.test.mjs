import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { redis } from '../src/lib/redis.ts';

// Next handles extensionless imports in the application. Resolve only this dependency for node:test.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(specifier === './redis' ? './redis.ts' : specifier, context);
  }
});
const { rateLimit } = await import('../src/lib/rate.ts');
const { cacheWrap, cacheBump } = await import('../src/lib/cache.ts');
hooks.deregister();

for (const connected of [true,false]) {
  test('一小时固定窗口边界，' + (connected ? '模拟 Redis 计数' : '内存降级'), async t => {
    let now = 3600000;
    t.mock.method(Date,'now',()=>now);
    t.mock.method(redis,'config',()=>({prefix:'test:'}));
    const counts = new Map();
    t.mock.method(redis,'incr',async key=>{
      if (!connected) return null;
      const count = 1 + (counts.get(key) || 0);
      counts.set(key,count);
      return count;
    });
    const expire = t.mock.method(redis,'expire',async()=>true);
    const limit = () => rateLimit('upload:'+connected,1,3600000);
    assert.equal(await limit(),true);
    if (connected) assert.equal(expire.mock.calls[0].arguments[1],3601);
    now += 3600;
    assert.equal(await limit(),false);
    now = 7199999;
    assert.equal(await limit(),false);
    now++;
    assert.equal(await limit(),true);
  });

  test('失效时丢弃迟到的加载结果，' + (connected ? '模拟共享缓存' : '内存降级'), async t => {
    const writes = [];
    t.mock.method(redis,'config',()=>({prefix:'test:'}));
    t.mock.method(redis,'get',async()=>null);
    t.mock.method(redis,'set',async(k,v)=>{writes.push(v);return connected;});
    t.mock.method(redis,'hgetall',async()=>connected ? {} : null);
    t.mock.method(redis,'hincrby',async()=>connected ? 1 : null);
    let loads = 0;
    const started = Promise.withResolvers(), release = Promise.withResolvers();
    const load = () => cacheWrap('list:'+connected,60,async()=>{
      if (++loads === 1) {
        started.resolve();
        await release.promise;
        return 'old';
      }
      return 'new';
    },['content']);
    const stale = load();
    await started.promise;
    await cacheBump('content');
    assert.equal(await load(),'new');
    release.resolve();
    assert.equal(await stale,'new');
    assert.deepEqual(writes,['"new"']);
    assert.equal(loads,2);
  });
}
