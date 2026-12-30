import { redis } from '../src/lib/redis.ts';

const action = process.argv[2];
try {
  if (action === 'start') console.log((await redis.startLocal()).detail);
  else if (action === 'warm') {
    const site = new URL(process.env.SITE_URL || '');
    if (!['https:','http:'].includes(site.protocol) || site.username || site.password) throw Error('请配置 SITE_URL');
    for (const path of ['/api/common/init','/api/boards','/api/categories','/api/tags','/api/banners','/api/home?view=widgets','/api/contents?type=article']) {
      const result = await fetch(new URL(path,site), {redirect:'error',signal:AbortSignal.timeout(10000)});
      if (!result.ok || (await result.json()).code !== 200) throw Error('预热失败 ' + path);
      console.log(path,result.status);
    }
  } else if (action === 'flush') {
    if (!/^[\w:-]+:$/.test(process.env.REDIS_PREFIX || '')) throw Error('需要显式设置项目专属 REDIS_PREFIX');
    if (!(await redis.ping())) throw Error('Redis 不可用');
    // Advance cache versions without deleting counters or unrelated projects.
    for (const tag of ['content','settings','taxonomy','home','misc']) {
      if (await redis.hincrby(redis.config().prefix + redis.versionKey, tag, 1) === null) throw Error('失效操作失败');
    }
    console.log('缓存版本已更新');
  } else if (action === 'status' || action === 'probe') {
    const pong = await redis.ping();
    console.log(redis.status(), pong || '');
    if (!pong && redis.config().enabled) process.exitCode = 1;
  } else throw Error('未知缓存操作');
} finally { redis.reset(); }
