/**
 * 浏览器端采集的 IP 归属地信息（公网 IP / 归属地 / 国家 / 省市 / 运营商）。
 *
 * 背景：服务器侧调用 B 站 IP 库时，若拿不到用户公网 IP（内网直连、CDN 回源后未透传真实 IP），
 * 只能退化成「查服务器自己出口 IP」，导致全站用户都显示服务器的地理位置。
 * 现在由前端拿到用户公网 IP 后向 /api/common/ip-meta 取 B 站 IP 库结果，写入 Cookie 随请求回传后端，
 * 后端写注册信息 / 评论 / 内容 / 登录提醒时直接读这份回传数据。
 *
 * 该文件同时被浏览器组件与服务端库引用：只放纯函数与常量，不引任何 next/server 依赖。
 */
export interface ClientGeo {
  ip: string | null;
  location: string | null;
  country: string | null;
  province: string | null;
  city: string | null;
  isp: string | null;
}

export const CLIENT_GEO_COOKIE = 'isvrc_geo';
export const CLIENT_GEO_MAX_AGE = 6 * 60 * 60; // 6 小时，与后端 B 站 IP 库缓存 TTL 一致

const LIMITS = { ip: 45, location: 120, country: 60, province: 40, city: 40, isp: 80 } as const;
/** 空值 / 保留段 / 查询失败占位：一律视为无效，避免把「未知」写入 Cookie 后长期卡死 */
const INVALID_GEO = /保留|局域网|内网|未知|本机|共享|^(null|undefined|none|unknown|n\/a)$/i;
const IP_TEXT = /^[0-9a-fA-F:.]+$/;

/** 清洗单个字段：去控制字符与尖括号，限制长度，空串归 null */
function cleanField(value: unknown, max: number): string | null {
  const s = String(value ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .trim()
    .slice(0, max);
  return s || null;
}

function cleanGeoField(value: unknown, max: number): string | null {
  const s = cleanField(value, max);
  if (!s || INVALID_GEO.test(s)) return null;
  return s;
}

function cleanIpField(value: unknown): string | null {
  const s = cleanField(value, LIMITS.ip);
  if (!s || !IP_TEXT.test(s)) return null;
  return s;
}

/** 归一化一份前端回传的归属地；至少要有归属地/国家/省份之一才有效 */
export function normalizeClientGeo(input: Partial<ClientGeo> | null | undefined): ClientGeo | null {
  if (!input || typeof input !== 'object') return null;
  const geo: ClientGeo = {
    ip: cleanIpField(input.ip),
    location: cleanGeoField(input.location, LIMITS.location),
    country: cleanGeoField(input.country, LIMITS.country),
    province: cleanGeoField(input.province, LIMITS.province),
    city: cleanGeoField(input.city, LIMITS.city),
    isp: cleanGeoField(input.isp, LIMITS.isp),
  };
  if (!geo.location && !geo.country && !geo.province) return null;
  return geo;
}

/** 编码为 Cookie 值：短键 JSON + encodeURIComponent，控制体积（约 150~260 字节） */
export function encodeClientGeo(geo: ClientGeo): string {
  return encodeURIComponent(JSON.stringify({
    ip: geo.ip || '',
    l: geo.location || '',
    c: geo.country || '',
    p: geo.province || '',
    ci: geo.city || '',
    i: geo.isp || '',
  }));
}

/** 解码 Cookie / 请求头里的归属地（同时兼容短键与完整键、已编码与未编码） */
export function decodeClientGeo(raw: string | null | undefined): ClientGeo | null {
  if (!raw) return null;
  try {
    let text = String(raw);
    if (text.includes('%')) {
      try { text = decodeURIComponent(text); } catch { /* 保留原串继续尝试 */ }
    }
    const obj = JSON.parse(text);
    if (!obj || typeof obj !== 'object') return null;
    return normalizeClientGeo({
      ip: obj.ip ?? obj.addr,
      location: obj.l ?? obj.location,
      country: obj.c ?? obj.country,
      province: obj.p ?? obj.province,
      city: obj.ci ?? obj.city,
      isp: obj.i ?? obj.isp,
    });
  } catch {
    return null;
  }
}