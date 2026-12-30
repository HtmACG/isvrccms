// 本机 Redis 专项。仅使用本进程随机生成的前缀，不加载站点 .env。
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import { setTimeout as delay } from 'node:timers/promises';

const prefix = 'cmsqa:' + randomUUID() + ':';
delete process.env.REDIS_URL;
Object.assign(process.env, {
  REDIS_HOST:'127.0.0.1', REDIS_PORT:'6379', REDIS_DB:'0', REDIS_PASSWORD:'',
  REDIS_AUTOSTART:'0', REDIS_DISABLE:'0', REDIS_PREFIX:prefix
});
const {redis} = await import('../src/lib/redis.ts');
const hooks = registerHooks({
  resolve(name, context, next) {
    return next(name === './redis' ? './redis.ts' : name, context);
  }
});
const {cacheWrap, cacheBump, cacheFlush, cacheStats} = await import('../src/lib/cache.ts');
const {rateLimit, seenToday} = await import('../src/lib/rate.ts');
hooks.deregister();
const ttl = key => Number(execFileSync('redis-cli',['-h','127.0.0.1','-p','6379','-n','0','TTL',key]));
const keys = pattern => redis.scan(prefix + pattern);
try {
  assert.equal(redis.config().prefix,prefix);
  assert.equal(await redis.ping(),'PONG');
  let loads = 0;
  const read = () => cacheWrap('article',30,async()=>++loads,['content']);
  assert.deepEqual(await Promise.all(Array.from({length:30},read)),Array(30).fill(1));
  assert.equal(await read(),1);
  await delay(1600);
  assert.equal(await read(),1);
  const {counters} = await cacheStats();
  assert.equal(counters.redisHits,1);
  assert.equal(counters.hits,1);
  assert.equal(counters.coalesced,29);
  await cacheBump('taxonomy');
  assert.equal(await read(),1);
  await cacheBump('content');
  assert.equal(await read(),2);
  console.log('并发合并、两级命中和按域失效通过',counters);

  const id = 'sample-user';
  assert.equal(await rateLimit(id,1,60000),true);
  assert.equal(await seenToday(id),false);
  const [rl] = await keys('rl:*'), [seen] = await keys('seen:*');
  assert.ok(rl && seen && !rl.includes(id) && !seen.includes(id));
  assert.ok(ttl(rl)>0 && ttl(rl)<=61 && ttl(seen)>0 && ttl(seen)<=93600);
  assert.equal(await cacheFlush(),true);
  assert.equal(await read(),3);
  assert.equal(await redis.get(rl),'1');
  assert.equal(await seenToday(id),true);
  const counter = prefix+'counter';
  await redis.set(counter,'3');
  assert.equal(ttl(counter),-1);
  assert.equal(await redis.incrWithTTL(counter,30),4);
  assert.equal(await redis.incrWithTTL(counter,90),5);
  assert.ok(ttl(counter)>0 && ttl(counter)<=30);
  console.log('清理保留计数、标识摘要、旧键补期及窗口不续期通过');
} finally {
  const owned = await keys('*');
  assert.ok(owned.every(key=>key.startsWith(prefix)));
  if (owned.length) await redis.del(...owned);
  redis.reset();
}
