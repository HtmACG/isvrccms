/**
 * 限速 / 当日去重
 *
 * 有 Redis 时走 Redis 计数（多进程 / 多实例部署口径一致）；
 * Redis 不可用时自动退回进程内滑动窗口，保证单机也能正常工作。
 */
import { redis } from './redis';

/* ----------------------------- 进程内兜底实现 ----------------------------- */

const buckets = new Map<string, number[]>();

function localRateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const list = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (list.length >= max) {
    buckets.set(key, list);
    return false;
  }
  list.push(now);
  buckets.set(key, list);
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (!v.length || now - v[v.length - 1] > windowMs) buckets.delete(k);
  }
  return true;
}

const daySeen = new Map<string, string>();

function localSeenToday(key: string): boolean {
  const day = new Date().toISOString().slice(0, 10);
  if (daySeen.get(key) === day) return true;
  daySeen.set(key, day);
  if (daySeen.size > 20000) daySeen.clear();
  return false;
}

/* -------------------------------- Redis 实现 ------------------------------- */

/**
 * 固定窗口限速：返回 true 表示放行。
 * 窗口按 windowMs 对齐到整数槽位，避免每个 key 各自计时导致的内存膨胀。
 */
export async function rateLimit(key: string, max: number, windowMs: number): Promise<boolean> {
  const slot = Math.floor(Date.now() / windowMs);
  const redisKey = `${redis.config().prefix}rl:${Math.round(windowMs / 1000)}:${slot}:${key}`;
  const count = await redis.incr(redisKey);
  if (count === null) return localRateLimit(key, max, windowMs);
  if (count === 1) await redis.expire(redisKey, Math.ceil(windowMs / 1000) + 1);
  return count <= max;
}

/** 当日去重：同 key 当天第二次起返回 true（浏览量防刷） */
export async function seenToday(key: string): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10);
  const redisKey = `${redis.config().prefix}seen:${day}:${key}`;
  const count = await redis.incr(redisKey);
  if (count === null) return localSeenToday(key);
  if (count === 1) await redis.expire(redisKey, 26 * 3600);
  return count > 1;
}
