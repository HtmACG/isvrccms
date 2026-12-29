import type { NextRequest } from 'next/server';
import { CLIENT_GEO_COOKIE, decodeClientGeo } from './client-geo';

const BILI_IP_API = 'https://api.live.bilibili.com/ip_service/v1/ip_service/get_ip_addr';
const TTL = 6 * 60 * 60 * 1000;
const NEGATIVE_TTL = 30 * 1000;
const cache = new Map<string, { at: number; value: string | null }>();

/** 归一化 IP：去空白/引号、拆 IPv6 方括号与 IPv4 端口、去掉 IPv6 映射 IPv4 前缀（::ffff:1.2.3.4） */
export function normalizeIp(raw: string | null | undefined): string {
  let ip = String(raw || '').trim().replace(/^"|"$/g, '');
  if (!ip) return '';
  if (ip.startsWith('[')) {
    const end = ip.indexOf(']');
    if (end > 0) ip = ip.slice(1, end);
  } else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ip)) {
    // CloudFront-Viewer-Address 等格式：1.2.3.4:12345
    ip = ip.slice(0, ip.lastIndexOf(':'));
  }
  if (ip.toLowerCase().startsWith('::ffff:')) ip = ip.slice(7);
  return ip;
}

export function isValidIpv4(ip: string): boolean {
  const parts = ip.split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255);
}

export function isValidIpv6(ip: string): boolean {
  if (!ip || !ip.includes(':') || !/^[0-9a-fA-F:]+$/.test(ip)) return false;
  const dbl = ip.split('::').length - 1;
  if (dbl > 1) return false;
  const groups = ip.split(':').filter(Boolean);
  if (groups.some((g) => g.length > 4)) return false;
  return dbl === 1 ? groups.length <= 7 : groups.length === 8;
}

export function isValidIp(ip: string): boolean {
  return isValidIpv4(ip) || isValidIpv6(ip);
}

export function isPrivateIp(ip: string) {
  if (!ip) return true;
  if (ip === '::1' || ip === '::') return true;
  if (ip.includes(':')) {
    // IPv6：回环 / 链路本地(fe80) / 唯一本地(fc00::/7，即 fc/fd 开头) 视为内网，其余按公网
    const low = ip.toLowerCase();
    return low.startsWith('fe80') || low.startsWith('fc') || low.startsWith('fd');
  }
  const m = ip.match(/^(\d+)\.(\d+)\./);
  if (!m) return true;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // CGNAT 100.64.0.0/10
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) // 基准测试保留段 198.18.0.0/15
  );
}

/** 可用于 B 站 IP 库查询的合法公网 IP（IPv4 / IPv6） */
export function isPublicIp(ip: string): boolean {
  return isValidIp(ip) && !isPrivateIp(ip);
}

function ipv4ToLong(ip: string): number | null {
  if (!isValidIpv4(ip)) return null;
  const parts = ip.split('.').map(Number);
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

const DEFAULT_TRUSTED_PROXIES = ['127.0.0.1', '::1'];

/**
 * 判断 TCP 对端（x-socket-ip）是否是可信任的反向代理 / CDN 回源节点。
 * 配置项 TRUSTED_PROXY_CIDRS：逗号/空白分隔的 IP 或 IPv4 CIDR；留空默认仅本机回环（127.0.0.1 / ::1）。
 * 写 `*` 表示信任任意对端（仅适用于源站防火墙只放行 CDN 回源、直连不可达的部署）。
 * 只有来自可信代理的连接才允许采信 X-Forwarded-For 等转发头——即使 TRUST_PROXY 被误开在直连部署上，
 * 外部客户端伪造 XFF / X-Real-IP / CF-Connecting-IP 也不会生效（新-08 / 新-09）。
 */
export function isTrustedProxy(ip: string, raw?: string | null): boolean {
  const target = normalizeIp(ip);
  if (!target) return false;
  const rules = String(raw ?? '').split(/[\s,，;；]+/).map((x) => x.trim()).filter(Boolean);
  const list = rules.length ? rules : DEFAULT_TRUSTED_PROXIES;
  if (list.includes('*')) return true;
  const targetLong = ipv4ToLong(target);
  for (const rule of list) {
    if (rule === target) return true;
    if (!rule.includes('/')) continue;
    const [base, bitsRaw] = rule.split('/');
    const bits = Number(bitsRaw);
    const baseLong = ipv4ToLong(normalizeIp(base));
    if (baseLong === null || targetLong === null || !Number.isInteger(bits) || bits < 0 || bits > 32) continue;
    const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
    if ((targetLong & mask) >>> 0 === (baseLong & mask) >>> 0) return true;
  }
  return false;
}

/**
 * 主流 CDN 回源时写入的「单值真实客户端 IP」请求头（按可信度排序）。
 * 这些头必须由 CDN 边缘覆盖写入，且只有 socket 对端命中可信代理名单时才会被采信。
 */
const CDN_CLIENT_IP_HEADERS = [
  'eo-connecting-ip',        // 腾讯云 EdgeOne
  'ali-cdn-real-ip',         // 阿里云 CDN
  'cf-connecting-ip',        // Cloudflare
  'true-client-ip',          // Akamai / Cloudflare Enterprise
  'fastly-client-ip',        // Fastly
  'cloudfront-viewer-address', // AWS CloudFront（ip:port）
  'x-real-ip',               // Nginx / 通用反代
  'x-client-ip',             // 通用 CDN / WAF
] as const;

function firstPublicFromHeaders(get: (name: string) => string | null, headers: readonly string[]): string | null {
  for (const h of headers) {
    const raw = get(h);
    if (!raw) continue;
    // 某些实现会在单值头里带端口或多个值，取第一个并按 IP 规则校验
    const ip = normalizeIp(String(raw).split(',')[0]);
    if (isPublicIp(ip)) return ip;
  }
  return null;
}

/**
 * 从请求头挑出客户端真实 IP：
 * - x-socket-ip 由运行时 wrapper（scripts/server-wrap.cjs）从 TCP 连接注入，客户端无法伪造；
 * - TRUST_PROXY=1 且 socket 对端在 TRUSTED_PROXY_CIDRS（默认仅本机回环）内：才信任反代 / CDN 追加的转发头：
 *   1) 若配置了 CDN_IP_HEADER（如 EO-Connecting-IP），优先取该头；
 *   2) 其次按顺序识别主流 CDN 的单值真实 IP 头（EdgeOne / 阿里云 CDN / Cloudflare / Akamai / Fastly / CloudFront / Nginx）；
 *   3) 再取 X-Forwarded-For 最左侧的公网 IP（原始客户端，跳过内网跳板）；
 * - 直连部署或 socket 对端不是可信代理：只用 socket 注入头，忽略客户端自带的转发头，防伪造。
 * 都拿不到时返回 'direct'（调用方按出口 IP 自查兜底，但 IP 归属地已不再使用服务器出口 IP）。
 */
export function pickClientIp(
  get: (name: string) => string | null,
  opts: { trustProxy: boolean; trustedProxies?: string | null; cdnHeader?: string | null },
): string {
  const socketIp = normalizeIp(get('x-socket-ip'));
  if (opts.trustProxy && isTrustedProxy(socketIp, opts.trustedProxies)) {
    const configured = String(opts.cdnHeader || '').trim().toLowerCase();
    if (configured) {
      const fromConfigured = firstPublicFromHeaders(get, [configured]);
      if (fromConfigured) return fromConfigured;
    }
    const fromCdn = firstPublicFromHeaders(get, CDN_CLIENT_IP_HEADERS);
    if (fromCdn) return fromCdn;
    const chain = String(get('x-forwarded-for') || '').split(',').map((x) => normalizeIp(x)).filter(Boolean);
    const firstPublic = chain.find((ip) => isPublicIp(ip));
    if (firstPublic) return firstPublic;
    if (chain[0]) return chain[0];
  }
  return socketIp || 'direct';
}

/** 清洗 B 站 IP 库返回的单个归属地字段：把「未知 / 保留 / 内网」等占位值归 null */
export function cleanGeoField(raw: unknown, max = 80): string | null {
  const s = String(raw ?? '').trim().replace(/[\u0000-\u001f\u007f<>]/g, '').slice(0, max);
  if (!s) return null;
  if (/保留|局域网|内网|未知|本机|共享/.test(s)) return null;
  if (/^(null|undefined|none|unknown|n\/a)$/i.test(s)) return null;
  return s;
}

export function formatLocation(data: { country?: string; province?: string; city?: string } | null | undefined): string | null {
  const country = cleanGeoField(data?.country, 60);
  const province = cleanGeoField(data?.province, 40);
  const city = cleanGeoField(data?.city, 40);
  if (country && /\.(com|net|org|cn|io)$/i.test(country)) return null;
  if (!country) return province || null;
  if (country === '中国' || country === 'China') return province || city || country;
  return country;
}

/**
 * 解析 IP 归属地展示串。
 * 仅接受合法公网 IP：内网 IP / direct 直接返回 null，绝不再「不带 ip 参数」查 B 站（那会查到服务器自己的出口 IP）。
 */
export async function resolveIpLocation(ip: string): Promise<string | null> {
  const meta = await resolveIpMeta(ip);
  return meta?.location || null;
}

export interface IpMeta { ip: string | null; location: string | null; country: string | null; province: string | null; city: string | null; isp: string | null }

const metaCache = new Map<string, { at: number; value: IpMeta | null }>();

/** 按「指定公网 IP」查 B 站 IP 库：国家 / 省市 / 运营商 / 展示归属地。内网 IP 直接返回 null。 */
export async function resolveIpMeta(ip: string): Promise<IpMeta | null> {
  const normalized = normalizeIp(ip);
  if (!isPublicIp(normalized)) return null;
  const hit = metaCache.get(normalized);
  if (hit && Date.now() - hit.at < (hit.value ? TTL : NEGATIVE_TTL)) return hit.value;
  let value: IpMeta | null = null;
  try {
    const res = await fetch(`${BILI_IP_API}?ip=${encodeURIComponent(normalized)}`, {
      signal: AbortSignal.timeout(5000),
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Referer: 'https://www.bilibili.com/',
      },
    });
    if (!res.ok) throw new Error(`bili ip api ${res.status}`);
    const body = await res.json();
    if (body?.code === 0 && body.data) {
      const d = body.data as { addr?: string; country?: string; province?: string; city?: string; isp?: string };
      const country = cleanGeoField(d.country, 60);
      const province = cleanGeoField(d.province, 40);
      const city = cleanGeoField(d.city, 40);
      const isp = cleanGeoField(d.isp, 80);
      const location = formatLocation({ country: country || undefined, province: province || undefined, city: city || undefined });
      const addr = normalizeIp(d.addr || '');
      const resolvedIp = isPublicIp(addr) ? addr : normalized;
      if (location || country || province || city || isp) {
        value = { ip: resolvedIp, location, country, province, city, isp };
      }
    }
  } catch {
    value = null;
  }
  metaCache.set(normalized, { at: Date.now(), value });
  return value;
}

/**
 * 读取浏览器端采集并回传的归属地（Cookie isvrc_geo，其次兼容请求头 x-client-geo）。
 * 前端在拿到自己公网 IP 后查询 /api/common/ip-meta（B 站 IP 库）并写入该 Cookie，
 * 后续注册 / 登录 / 评论 / 发布等请求会自动携带，后端无需再猜客户端 IP。
 */
export function clientReportedMeta(request: NextRequest): IpMeta | null {
  let raw: string | undefined;
  try { raw = request.cookies.get(CLIENT_GEO_COOKIE)?.value; } catch { raw = undefined; }
  const geo = decodeClientGeo(raw || request.headers.get('x-client-geo'));
  const reportedIp = normalizeIp(geo?.ip || '');
  const ip = isPublicIp(reportedIp) ? reportedIp : null;
  if (!geo) return ip ? { ip, location: null, country: null, province: null, city: null, isp: null } : null;
  const location = geo.location || formatLocation({ country: geo.country || undefined, province: geo.province || undefined, city: geo.city || undefined });
  if (!location && !geo.country && !geo.province) return ip ? { ip, location: null, country: null, province: null, city: null, isp: null } : null;
  return { ip, location, country: geo.country, province: geo.province, city: geo.city, isp: geo.isp };
}

/** 请求级归属地解析：优先用前端回传的数据；没有时仅当客户端 IP 为公网 IP 才查 B 站 IP 库 */
export async function resolveRequestMeta(request: NextRequest, ip: string): Promise<IpMeta | null> {
  return clientReportedMeta(request) || (await resolveIpMeta(ip));
}

/** 请求级归属地展示串（评论 / 内容 ip_location、登录提醒 region 用） */
export async function resolveRequestLocation(request: NextRequest, ip: string): Promise<string | null> {
  const meta = await resolveRequestMeta(request, ip);
  return meta?.location || null;
}