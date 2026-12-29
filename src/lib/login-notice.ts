import type { NextRequest } from 'next/server';
import { notify } from './audit';
import { execute } from './db';
import { clientIp } from './http';
import { isPublicIp, normalizeIp, resolveRequestMeta } from './ip-location';

/** 从 User-Agent 归纳设备描述（旧版登录提醒口径：系统 · 浏览器） */
function parseDevice(ua: string): string {
  const os = /Windows NT 10/.test(ua) ? 'Windows 10/11'
    : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X/.test(ua) ? 'macOS'
    : /Android/.test(ua) ? 'Android'
    : /iPhone|iPad/.test(ua) ? 'iOS'
    : /Linux/.test(ua) ? 'Linux'
    : '未知系统';
  const browser = /Edg\//.test(ua) ? 'Edge'
    : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome'
    : /Safari\//.test(ua) ? 'Safari'
    : '未知浏览器';
  return `${os} · ${browser}`;
}

/**
 * 旧版「登录操作通知」回迁：密码 / 验证码 / 第三方登录成功后写一条 login 类通知，
 * content 为 JSON（device/method/region/country/province/city/isp/ip/time/text），
 * 详情页 /settings/login-notice/[id] 与消息中心登录卡片解析展示。
 * 客户端归属地优先读取前台采集回传的 Cookie（含用户真实公网 IP），避免 CDN 回源后取到服务器/节点 IP。
 * 通知失败不阻断登录主流程。
 */
export async function notifyLogin(userId: number, request: NextRequest, method: string) {
  try {
    const requestIp = clientIp(request);
    const meta = await resolveRequestMeta(request, requestIp);
    const directIp = normalizeIp(requestIp);
    const ip = meta?.ip || (isPublicIp(directIp) ? directIp : null) || '未知';
    const detail = {
      device: parseDevice(request.headers.get('user-agent') || ''),
      method,
      region: meta?.location || '未知地区',
      country: meta?.country || '未知',
      province: meta?.province || '未知',
      city: meta?.city || '未知',
      isp: meta?.isp || '未知',
      ip,
      time: new Date().toLocaleString('zh-CN', { hour12: false }),
      text: '如非本人操作，请立即修改密码并联系管理员。',
    };
    const id = await notify({ userId, category: 'login', title: '登录操作通知', content: JSON.stringify(detail) });
    if (id) await execute('UPDATE notifications SET link=? WHERE id=?', [`/settings/login-notice/${id}`, id]);
  } catch {
    /* 忽略：登录提醒属旁路通知 */
  }
}