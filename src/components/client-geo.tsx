'use client';
import * as React from 'react';
import {
  CLIENT_GEO_COOKIE, CLIENT_GEO_MAX_AGE, decodeClientGeo, encodeClientGeo, type ClientGeo,
} from '@/lib/client-geo';

const SESSION_KEY = 'isvrc_geo_v1';

type ApiGeo = {
  ip?: string | null;
  location?: string | null;
  country?: string | null;
  province?: string | null;
  city?: string | null;
  isp?: string | null;
  needPublicIp?: boolean;
};

/** 浏览器侧粗校验公网 IP（避免把内网/非法回显地址提交给后端） */
function isLikelyPublicIp(raw: string): boolean {
  const s = raw.trim();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(s)) {
    const p = s.split('.').map(Number);
    if (p.some((n) => n > 255)) return false;
    return !(
      p[0] === 0 || p[0] === 10 || p[0] === 127 ||
      (p[0] === 100 && p[1] >= 64 && p[1] <= 127) ||
      (p[0] === 169 && p[1] === 254) ||
      (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
      (p[0] === 192 && p[1] === 168) ||
      (p[0] === 198 && (p[1] === 18 || p[1] === 19))
    );
  }
  return /^[0-9a-fA-F:]{2,45}$/.test(s) && s.includes(':') && !/^(::1|::|fe80|fc|fd)/i.test(s);
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, ms = 3500): Promise<Response | null> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/** 浏览器直连取本机公网 IP 的回显服务（均已确认带 Access-Control-Allow-Origin: *）：按国内可达性排序 */
async function discoverPublicIp(): Promise<string | null> {
  const readText = async (url: string) => {
    const r = await fetchWithTimeout(url, { cache: 'no-store' });
    if (!r?.ok) return null;
    return (await r.text()).trim() || null;
  };
  const readJsonIp = async (url: string, pick: (j: any) => unknown) => {
    const r = await fetchWithTimeout(url, { cache: 'no-store' });
    if (!r?.ok) return null;
    const j = await r.json().catch(() => null);
    return String(pick(j) || '').trim() || null;
  };
  const attempts: (() => Promise<string | null>)[] = [
    async () => {
      const r = await fetchWithTimeout('https://myip.ipip.net/json', { cache: 'no-store' });
      if (!r?.ok) return null;
      const j = await r.json().catch(() => null);
      return String(j?.data?.ip || '').trim() || null;
    },
    () => readText('https://api.ip.sb/ip'),
    async () => {
      const t = await readText('https://www.cloudflare.com/cdn-cgi/trace');
      if (!t) return null;
      const m = /^ip=(.+)$/m.exec(t);
      return m ? m[1].trim() : null;
    },
    () => readJsonIp('https://ipwho.is/', (j) => j?.ip),
    () => readJsonIp('https://api.ipify.org?format=json', (j) => j?.ip),
    () => readJsonIp('https://ipapi.co/json/', (j) => j?.ip),
    () => readText('https://4.ipw.cn'),
    () => readText('https://ident.me'),
  ];
  for (const attempt of attempts) {
    const ip = await attempt().catch(() => null);
    if (ip && isLikelyPublicIp(ip)) return ip;
  }
  return null;
}

async function queryIpMeta(ip?: string): Promise<ApiGeo | null> {
  const url = `/api/common/ip-meta${ip ? `?ip=${encodeURIComponent(ip)}` : ''}`;
  const r = await fetchWithTimeout(url, { credentials: 'same-origin', cache: 'no-store' }, 6000);
  if (!r?.ok) return null;
  const j = await r.json().catch(() => null);
  return (j?.data as ApiGeo) || null;
}

function saveGeo(data: ApiGeo, fallback?: ClientGeo | null) {
  const geo: ClientGeo = {
    ip: (String(data.ip || '').trim() || fallback?.ip) || null,
    location: data.location || fallback?.location || null,
    country: data.country || fallback?.country || null,
    province: data.province || fallback?.province || null,
    city: data.city || fallback?.city || null,
    isp: data.isp || fallback?.isp || null,
  };
  if (!geo.location && !geo.country && !geo.province) return;
  const encoded = encodeClientGeo(geo);
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${CLIENT_GEO_COOKIE}=${encoded}; path=/; max-age=${CLIENT_GEO_MAX_AGE}; SameSite=Lax${secure}`;
  try { window.sessionStorage.setItem(SESSION_KEY, JSON.stringify({ at: Date.now(), geo })); } catch { /* 忽略隐私模式 */ }
}

function readGeoCookie(): ClientGeo | null {
  const prefix = `${CLIENT_GEO_COOKIE}=`;
  const hit = document.cookie.split('; ').find((c) => c.startsWith(prefix));
  if (!hit) return null;
  return decodeClientGeo(hit.slice(prefix.length));
}

/**
 * 用户前台归属地采集器（全站挂载一次）：
 * 1) 先请求 /api/common/ip-meta：服务端能在 CDN 透传 / 直连公网时直接拿到真实公网 IP；
 * 2) 内网直连拿不到公网 IP 时，浏览器自己向公网 IP 回显服务取本机公网 IP，再带 ?ip= 查 B 站 IP 库；
 * 3) 结果写入 Cookie(isvrc_geo)，后续注册/登录/评论/发布等请求自动回传后端使用。
 * 采集失败静默忽略，不阻塞页面。
 */
export function ClientGeoCollector() {
  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      const existing = readGeoCookie();
      // 旧版 Cookie 可能只含 location（甚至把「未知」写死）而没有公网 IP：缺 IP 或归属地时重新采集一次
      if (existing?.ip && existing?.location) return;
      try {
        const cached = JSON.parse(window.sessionStorage.getItem(SESSION_KEY) || 'null') as { at: number; geo: ClientGeo } | null;
        if (cached?.geo?.ip && cached?.geo?.location && Date.now() - cached.at < CLIENT_GEO_MAX_AGE * 1000) {
          saveGeo(cached.geo as ApiGeo, existing);
          return;
        }
      } catch { /* 继续重新采集 */ }

      let data = await queryIpMeta();
      if (cancelled) return;
      if (!data?.location || data?.needPublicIp) {
        const publicIp = await discoverPublicIp();
        if (cancelled) return;
        if (publicIp) data = await queryIpMeta(publicIp);
      }
      if (!cancelled && (data?.location || data?.country || data?.province)) saveGeo(data, existing);
    })();
    return () => { cancelled = true; };
  }, []);
  return null;
}