import type { NextRequest } from 'next/server';
import { requireAdmin, ok, fail, ApiError } from '@/lib/http';
import { cacheFlush, cachePing, cacheStats } from '@/lib/cache';
import { redis } from '@/lib/redis';

export const dynamic = 'force-dynamic';

/** 缓存状态：连接信息、命中计数、进程内 L1 占用 */
export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request, 'cache:view');
    return ok(await cacheStats());
  } catch (error) { return fail(error); }
}

/** 缓存运维：test=重新连接并 PING / flush=清空本项目缓存 / start=拉起本机 redis */
export async function POST(request: NextRequest) {
  try {
    await requireAdmin(request, 'cache:edit');
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || 'test');
    if (action === 'flush') {
      const synced = await cacheFlush();
      return ok({ removed: 0, synced }, synced ? '业务缓存已失效' : '本机已清理，等待 Redis 同步');
    }
    if (action === 'start') {
      const result = await redis.startLocal();
      return ok({ ...result, stats: await cacheStats() }, result.detail);
    }
    if (action === 'test') {
      const result = await cachePing();
      return ok({ ...result, stats: await cacheStats() }, result.detail);
    }
    throw new ApiError(400, '未知操作', 'bad_request');
  } catch (error) { return fail(error); }
}
