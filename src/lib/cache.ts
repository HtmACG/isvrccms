/**
 * 两级缓存：进程内 L1（毫秒级，抗抖动） + Redis L2（跨进程共享，重启不丢）
 *
 * 降级策略：Redis 不可用时自动退化为「L1 + 直查数据库」，接口永远不会因为缓存挂掉而报错。
 *
 * 失效策略：按标签（tag）做版本号失效，避免 SCAN/DEL 风暴：
 *   key = <prefix><tag1><v1>.<tag2><v2>:<业务键>
 *   版本号存 Redis Hash `<prefix>__versions`，bump 时 HINCRBY +1，旧 key 自然过期。
 *   组合缓存（如首页聚合）同时挂多个标签，任一被 bump 都会生成新 key。
 */
import { redis } from './redis';

/** 缓存域：新增域时同步在此登记，便于后台展示与清理 */
export const CACHE_TAGS = ['settings', 'content', 'taxonomy', 'home', 'misc'] as const;
export type CacheTag = (typeof CACHE_TAGS)[number];

const L1_MAX = 500;
/** L1 最长存活时间：只用于吸收同一秒内的重复请求，跨进程一致性靠 Redis */
const L1_TTL_MS = 1500;
/** 单个值超过该字节数不进 L1（首页聚合这类大对象直接走 Redis，避免进程内存膨胀） */
const L1_MAX_VALUE = 128 * 1024;

interface L1Entry {
  value: unknown;
  expire: number;
}

const l1 = new Map<string, L1Entry>();
const inflight = new Map<string, Promise<unknown>>();
const localVer: Record<string, number> = {};

const stats = { hits: 0, redisHits: 0, misses: 0, loads: 0, errors: 0 };

let verState: { at: number; map: Record<string, number> } = { at: 0, map: {} };

function versionKey() {
  return `${redis.config().prefix}${redis.versionKey}`;
}

/** 读取各域当前版本号：本地值 + Redis 值取大，Redis 不可用时退化为纯本地 */
async function versions(): Promise<Record<string, number>> {
  const now = Date.now();
  if (now - verState.at < 1000) return verState.map;
  const map: Record<string, number> = { ...localVer };
  const remote = await redis.hgetall(versionKey());
  if (remote) {
    for (const [field, raw] of Object.entries(remote)) {
      const value = Number(raw) || 0;
      if (value > (map[field] || 0)) map[field] = value;
    }
  }
  for (const [field, value] of Object.entries(localVer)) map[field] = Math.max(value, map[field] || 0);
  Object.assign(localVer, map);
  verState = { at: now, map };
  return map;
}

async function fullKey(key: string, tags: string[]): Promise<string> {
  const { prefix } = redis.config();
  if (!tags.length) return `${prefix}${key}`;
  const version = await versions();
  const suffix = tags.map((tag) => `${tag}${version[tag] || 0}`).join('.');
  return `${prefix}${suffix}:${key}`;
}

function l1Get(fullKey: string): { hit: true; value: unknown } | { hit: false } {
  const entry = l1.get(fullKey);
  if (!entry) return { hit: false };
  if (entry.expire <= Date.now()) {
    l1.delete(fullKey);
    return { hit: false };
  }
  return { hit: true, value: entry.value };
}

function l1Set(fullKey: string, value: unknown, size = 0) {
  if (size > L1_MAX_VALUE) return;
  if (l1.size >= L1_MAX) {
    const now = Date.now();
    for (const [key, entry] of l1) {
      if (entry.expire <= now) l1.delete(key);
    }
    // 仍然超限就丢最早插入的一批（Map 保序）
    if (l1.size >= L1_MAX) {
      let drop = Math.ceil(L1_MAX * 0.2);
      for (const key of l1.keys()) {
        l1.delete(key);
        if (--drop <= 0) break;
      }
    }
  }
  l1.set(fullKey, { value, expire: Date.now() + L1_TTL_MS });
}

/** 读缓存：命中返回数据，未命中返回 undefined（业务值本身可以是 null） */
export async function cacheGet<T>(key: string, tags: string[] = [], pinned?: string): Promise<T | undefined> {
  try {
    const full = pinned ?? await fullKey(key, tags);
    const local = l1Get(full);
    if (local.hit) {
      stats.hits++;
      return local.value as T;
    }
    const raw = await redis.get(full);
    if (raw === null) {
      stats.misses++;
      return undefined;
    }
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      stats.errors++;
      return undefined;
    }
    l1Set(full, value, raw.length);
    stats.redisHits++;
    return value as T;
  } catch {
    stats.errors++;
    return undefined;
  }
}

/** 写缓存：ttl 单位秒，0 或负数表示不过期 */
export async function cacheSet<T>(key: string, value: T, ttlSeconds = 60, tags: string[] = [], pinned?: string): Promise<void> {
  if (value === undefined) return;
  try {
    const full = pinned ?? await fullKey(key, tags);
    let payload: string;
    try {
      payload = JSON.stringify(value);
    } catch {
      stats.errors++;
      return;
    }
    l1Set(full, value, payload.length);
    await redis.set(full, payload, ttlSeconds);
  } catch {
    stats.errors++;
  }
}

/** 缓存包装器：命中直接返回，未命中执行 loader 并回写（同进程并发只跑一次 loader） */
export async function cacheWrap<T>(
  key: string,
  ttlSeconds: number,
  loader: () => Promise<T>,
  tags: string[] = [],
): Promise<T> {
  const full = await fullKey(key, tags);
  const cached = await cacheGet<T>(key, tags, full);
  if (full !== await fullKey(key,tags)) return cacheWrap(key,ttlSeconds,loader,tags);
  if (cached !== undefined) return cached;
  const existing = inflight.get(full);
  if (existing) return existing as Promise<T>;
  const task = (async () => {
    try {
      stats.loads++;
      const value = await loader();
      if (full !== await fullKey(key,tags)) return cacheWrap(key,ttlSeconds,loader,tags);
      await cacheSet(key,value,ttlSeconds,tags,full);
      return value;
    } finally { inflight.delete(full); }
  })();
  inflight.set(full,task);
  return task;
}

/** 按域失效：内容/设置/分类变更后调用，跨进程立即生效 */
export async function cacheBump(...tags: string[]): Promise<void> {
  if (!tags.length) return;
  try {
    for (const tag of tags) {
      const next = await redis.hincrby(versionKey(), tag, 1);
      localVer[tag] = Math.max(next || 0, (localVer[tag] || 0) + 1);
    }
    verState = { at: 0, map: {} };
    l1.clear();
  } catch {
    stats.errors++;
  }
}

/** 清空本项目全部缓存键（不影响同实例的其他业务） */
export async function cacheFlush(): Promise<number> {
  l1.clear();
  verState = { at: 0, map: {} };
  for (const tag of Object.keys(localVer)) delete localVer[tag];
  const removed = await redis.flushPrefix();
  // 版本号本身也被清掉了：重新推进一轮，保证多进程下次读到同一个新版本
  await cacheBump(...CACHE_TAGS);
  return removed;
}

export interface CacheStats {
  redis: {
    status: string;
    host: string;
    port: number;
    db: number;
    prefix: string;
    password: boolean;
    version: string;
    usedMemory: string;
    connectedClients: string;
    error: string;
    fallbackDir: string;
    autoStart: boolean;
  };
  local: { entries: number; max: number; ttlMs: number };
  counters: typeof stats;
}

export async function cacheStats(): Promise<CacheStats> {
  const config = redis.config();
  const info = await redis.info();
  return {
    redis: {
      status: redis.status(),
      host: config.host,
      port: config.port,
      db: config.db,
      prefix: config.prefix,
      password: Boolean(config.password),
      version: info?.version || '',
      usedMemory: info?.usedMemory || '',
      connectedClients: info?.connectedClients || '',
      error: redis.error(),
      fallbackDir: config.fallbackDir,
      autoStart: config.autoStart,
    },
    local: { entries: l1.size, max: L1_MAX, ttlMs: L1_TTL_MS },
    counters: { ...stats },
  };
}

/** 后台「测试连接」用：主动连一次并回读 PING */
export async function cachePing(): Promise<{ ok: boolean; detail: string; status: string }> {
  redis.reset();
  const pong = await redis.ping();
  return {
    ok: pong === 'PONG',
    detail: pong === 'PONG' ? 'PONG' : redis.error() || '无法连接 Redis',
    status: redis.status(),
  };
}
