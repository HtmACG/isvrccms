/**
 * 限速 / 当日去重
 *
 * 有 Redis 时走 Redis 计数（多进程 / 多实例部署口径一致）；
 * Redis 不可用时自动退回进程内固定窗口，保证单机也能正常工作。
 */
import { createHash } from 'node:crypto';
import { redis } from './redis';

/* ----------------------------- 进程内兜底实现 ----------------------------- */

const buckets = new Map<string, { count: number; expires: number }>();

function localRateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = buckets.get(key) || { count: 0, expires: (Math.floor(now / windowMs) + 1) * windowMs };
  if (bucket.count >= max) return false;
  bucket.count++;
  buckets.set(key, bucket);
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (v.expires <= now) buckets.delete(k);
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

// 不把 IP、用户名等原始标识写进 Redis 键名。
function counterId(key: string) {
  return createHash('sha256').update(key).digest('hex');
}

/**
 * 固定窗口限速：返回 true 表示放行。
 * 窗口按 windowMs 对齐到整数槽位，避免每个 key 各自计时导致的内存膨胀。
 */
export async function rateLimit(key: string, max: number, windowMs: number): Promise<boolean> {
  const slot = Math.floor(Date.now() / windowMs);
  const redisKey = `${redis.config().prefix}rl:${Math.round(windowMs / 1000)}:${slot}:${counterId(key)}`;
  const count = await redis.incrWithTTL(redisKey, Math.ceil(windowMs / 1000) + 1);
  if (count === null) return localRateLimit(redisKey, max, windowMs);
  return count <= max;
}

/** 当日去重：同 key 当天第二次起返回 true（浏览量防刷） */
export async function seenToday(key: string): Promise<boolean> {
  const day = new Date().toISOString().slice(0, 10);
  const redisKey = `${redis.config().prefix}seen:${day}:${counterId(key)}`;
  const count = await redis.incrWithTTL(redisKey, 26 * 3600);
  if (count === null) return localSeenToday(key);
  return count > 1;
}
