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
    const increment = t.mock.method(redis,'incrWithTTL',async key=>{
      if (!connected) return null;
      const count = 1 + (counts.get(key) || 0);
      counts.set(key,count);
      return count;
    });
    const limit = () => rateLimit('upload:'+connected,1,3600000);
    assert.equal(await limit(),true);
    assert.equal(increment.mock.calls[0].arguments[1],3601);
    assert.doesNotMatch(increment.mock.calls[0].arguments[0], /upload/);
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

test('同键并发只读写一次，失效不清限流计数，失败能回源',async t=>{
  t.mock.method(redis,'config',()=>({prefix:'qa:',enabled:false}));
  t.mock.method(redis,'hgetall',async()=>({}));
  t.mock.method(redis,'hincrby',async()=>1);
  const get=t.mock.method(redis,'get',async()=>null);
  const write=t.mock.method(redis,'set',async()=>true);
  const del=t.mock.method(redis,'del',async()=>0);
  const { cacheFlush }=await import('../src/lib/cache.ts');
  await cacheFlush();
  assert.equal(del.mock.callCount(),0);
  let loads=0;
  const read=()=>cacheWrap('public',30,async()=>++loads,['taxonomy']);
  assert.deepEqual(await Promise.all(Array.from({length:30},read)),Array(30).fill(1));
  assert.equal(get.mock.callCount(),1);
  const ttl=write.mock.calls[0].arguments[2];
  assert.ok(ttl>=27 && ttl<=30);
  await cacheBump('taxonomy');
  get.mock.mockImplementation(async()=>{throw Error('offline')});
  assert.equal(await read(),2);
});

test('失效写失败时不读取旧共享值，恢复后补推版本',async t=>{
  t.mock.method(redis,'config',()=>({prefix:'reconnect:',enabled:true}));
  let online=false;
  t.mock.method(redis,'hgetall',async()=>online ? {settings:'8'} : null);
  const bump=t.mock.method(redis,'hincrby',async()=>online ? 9 : null);
  const get=t.mock.method(redis,'get',async()=>'"stale"');
  const set=t.mock.method(redis,'set',async()=>true);
  await cacheBump('settings');
  const read=()=>cacheWrap('init',30,async()=>'new',['settings']);
  assert.equal(await read(),'new');
  assert.equal(get.mock.callCount(),0);
  assert.equal(set.mock.callCount(),0);
  online=true;
  const later=Date.now()+2000;
  t.mock.method(Date,'now',()=>later);
  get.mock.mockImplementation(async()=>null);
  assert.equal(await read(),'new');
  assert.equal(bump.mock.callCount(),2);
  assert.equal(set.mock.calls[0].arguments[0],'reconnect:settings9:init');
});
