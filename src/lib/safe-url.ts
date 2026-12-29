import { lookup } from 'node:dns/promises';
import { isPrivateIp, normalizeIp } from './ip-location';

/**
 * 出站请求 SSRF 防护（A-04）：
 * - 仅允许 http/https；
 * - 目标是 IP 时直接校验；是域名时解析全部地址，任一落在内网/回环/链路本地即拒绝；
 * - 运维确需访问的内网服务（如本机图床）通过环境变量 OUTBOUND_ALLOW_HOSTS 显式加白（逗号分隔的主机名/IP）。
 * 校验失败抛错，调用方按各自降级逻辑处理（水印跳过 / 图床回退本地 / 头像跳过）。
 */
/** 出站主机校验：禁止内网 / 回环 / 链路本地地址；OUTBOUND_ALLOW_HOSTS 中的主机显式加白 */
export async function assertPublicHost(rawHost: string): Promise<void> {
  const host = String(rawHost || '').trim().replace(/^\[|\]$/g, '');
  if (!host) throw new Error('出站主机不能为空');
  const allow = String(process.env.OUTBOUND_ALLOW_HOSTS || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (allow.includes(host.toLowerCase())) return;
  const looksIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':');
  if (looksIp && isPrivateIp(normalizeIp(host))) throw new Error('禁止向内网地址发起出站请求');
  let addrs;
  try { addrs = await lookup(host, { all: true }); } catch { throw new Error('出站域名解析失败'); }
  if (!addrs.length || addrs.some((a) => isPrivateIp(normalizeIp(a.address)))) throw new Error('禁止向内网地址发起出站请求');
}

export async function assertPublicUrl(raw: string): Promise<URL> {
  let u: URL;
  try { u = new URL(raw); } catch { throw new Error('非法的出站 URL'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('仅允许 http/https 出站请求');
  await assertPublicHost(u.hostname.replace(/^\[|\]$/g, ''));
  return u;
}