import type { NextRequest } from 'next/server';
import { ApiError, clientIp, fail, ok } from '@/lib/http';
import { isValidIp, isPublicIp, normalizeIp, resolveIpMeta } from '@/lib/ip-location';
import { rateLimit } from '@/lib/rate';

export const dynamic = 'force-dynamic';

const EMPTY = { location: null, country: null, province: null, city: null, isp: null } as const;

/**
 * 用户前台采集归属地 / 运营商用的 B 站 IP 库查询入口。
 *
 * 为什么不让浏览器直接请求 B 站接口：api.live.bilibili.com 对带 Origin 的跨站请求一律 403（无 CORS），
 * 浏览器侧无法直连。因此改为「浏览器先拿到自己的公网 IP（CDN 透传或公网 IP 回显服务），
 * 再带 ?ip= 调本接口」，由本接口按这个公网 IP 查 B 站 IP 库并把结果交还前台，
 * 前台写入 Cookie(isvrc_geo) 后再随注册 / 评论 / 发布等请求回传后端。
 *
 * 注意：无 ?ip= 且服务端看到的客户端 IP 是内网 IP 时，直接返回 needPublicIp=true，
 * 绝不退化成「查服务器自己的出口 IP」。
 */
export async function GET(request: NextRequest) {
  try {
    const fromQuery = request.nextUrl.searchParams.get('ip');
    let ip: string;
    if (fromQuery !== null && fromQuery !== '') {
      ip = normalizeIp(fromQuery);
      if (!isValidIp(ip)) throw new ApiError(400, 'IP 格式不正确', 'bad_request');
      if (!isPublicIp(ip)) throw new ApiError(400, '仅支持公网 IP', 'bad_request');
    } else {
      ip = normalizeIp(clientIp(request));
      if (!isPublicIp(ip)) {
        // 内网直连拿不到客户端公网 IP：让前台先取公网 IP 再带上 ?ip= 重试
        return ok({ ip: null, ...EMPTY, needPublicIp: true });
      }
    }
    if (!(await rateLimit(`ipmeta:${clientIp(request)}`, 60, 60_000))) {
      throw new ApiError(429, '请求过于频繁，请稍后再试', 'too_many_requests');
    }
    const meta = await resolveIpMeta(ip);
    return ok({ ip, ...(meta || EMPTY) }, 'ok', 200, { 'Cache-Control': 'public, max-age=600' });
  } catch (error) {
    return fail(error);
  }
}