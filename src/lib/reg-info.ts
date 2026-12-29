import type { NextRequest } from 'next/server';
import { execute } from './db';
import { clientIp } from './http';
import { resolveRequestMeta } from './ip-location';

/** 轻量 UA 解析：设备类型 / 浏览器 / 操作系统（注册信息统计用，不追求精确版本号） */
export function parseUserAgent(ua: string): { device: string; browser: string; os: string } {
  const s = ua || '';
  let os = '未知';
  if (/Windows NT 10/.test(s)) os = 'Windows 10/11';
  else if (/Windows NT 6\.3/.test(s)) os = 'Windows 8.1';
  else if (/Windows NT 6\.1/.test(s)) os = 'Windows 7';
  else if (/Windows/.test(s)) os = 'Windows';
  else if (/HarmonyOS/i.test(s)) os = 'HarmonyOS';
  else if (/Android\s*([\d.]+)?/i.test(s)) os = `Android${RegExp.$1 ? ' ' + RegExp.$1 : ''}`;
  else if (/iPhone|iPad|iPod/i.test(s)) { const m = s.match(/OS\s+([\d_]+)/); os = `iOS${m ? ' ' + m[1].replace(/_/g, '.') : ''}`; }
  else if (/Mac OS X\s*([\d_.]+)?/.test(s)) os = `macOS${RegExp.$1 ? ' ' + RegExp.$1.replace(/_/g, '.') : ''}`;
  else if (/Linux/.test(s)) os = 'Linux';

  let browser = '未知';
  const pick = (re: RegExp, name: string, ver = true) => {
    const m = s.match(re);
    if (m) { browser = ver && m[1] ? `${name} ${m[1].split('.')[0]}` : name; return true; }
    return false;
  };
  if (/MicroMessenger/i.test(s)) pick(/MicroMessenger\/([\d.]+)/i, '微信内置');
  else if (/QQBrowser/i.test(s)) pick(/QQBrowser\/([\d.]+)/i, 'QQ浏览器');
  else if (/UCBrowser/i.test(s)) pick(/UCBrowser\/([\d.]+)/i, 'UC浏览器');
  else if (/baiduboxapp|BIDUBrowser/i.test(s)) browser = '百度';
  else if (/DingTalk/i.test(s)) browser = '钉钉内置';
  else if (/Edg(e|A|iOS)?\//i.test(s)) pick(/Edg(?:e|A|iOS)?\/([\d.]+)/i, 'Edge');
  else if (/OPR\//i.test(s)) pick(/OPR\/([\d.]+)/i, 'Opera');
  else if (/Firefox\//i.test(s)) pick(/Firefox\/([\d.]+)/i, 'Firefox');
  else if (/Chrome\//i.test(s)) pick(/Chrome\/([\d.]+)/i, 'Chrome');
  else if (/Safari\//i.test(s) && /Version\//i.test(s)) pick(/Version\/([\d.]+)/i, 'Safari');
  else if (/bot|spider|crawler|curl|python|postman/i.test(s)) browser = '脚本/爬虫';

  let device = '电脑';
  if (/bot|spider|crawler|curl|python|postman/i.test(s)) device = '机器人';
  else if (/iPad|Tablet|PlayBook|Silk|(Android(?!.*Mobile))/i.test(s)) device = '平板';
  else if (/Mobile|iPhone|iPod|Windows Phone|Android/i.test(s)) device = '手机';

  return { device, browser, os };
}

export interface RegInfo {
  reg_ip: string | null; reg_location: string | null; reg_country: string | null; reg_isp: string | null;
  reg_device: string | null; reg_browser: string | null; reg_os: string | null;
}

/** 注册时采集：IP + 归属地/国家/运营商（B 站 IP 库）+ 设备/浏览器/系统（UA） */
export async function collectRegInfo(request: NextRequest): Promise<RegInfo> {
  const rawIp = clientIp(request);
  const ip = rawIp && rawIp !== 'direct' ? rawIp : '';
  const { device, browser, os } = parseUserAgent(request.headers.get('user-agent') || '');
  let meta = null;
  try { meta = await resolveRequestMeta(request, ip); } catch { meta = null; }
  return {
    reg_ip: ip || null,
    reg_location: meta?.location || null,
    reg_country: meta?.country || null,
    reg_isp: meta?.isp || null,
    reg_device: device,
    reg_browser: browser,
    reg_os: os,
  };
}

export const REG_COLUMNS = ['reg_ip', 'reg_location', 'reg_country', 'reg_isp', 'reg_device', 'reg_browser', 'reg_os'] as const;

/** 登录时补采：老用户注册时未记录 IP 归属地，登录成功后通过 B 站 IP 库补齐一次。
 *  异步执行不阻塞登录；只补缺失字段，不覆盖已有注册信息；失败静默忽略。 */
export function backfillRegLocation(user: { id: number; reg_location?: string | null } | null | undefined, request: NextRequest): void {
  if (!user?.id || user.reg_location) return;
  void (async () => {
    try {
      const rawIp = clientIp(request);
      const ip = rawIp && rawIp !== 'direct' ? rawIp : '';
      const meta = await resolveRequestMeta(request, ip);
      if (!meta?.location) return;
      await execute(
        `UPDATE users SET reg_ip=COALESCE(NULLIF(reg_ip,''),?), reg_location=?, reg_country=COALESCE(NULLIF(reg_country,''),?), reg_isp=COALESCE(NULLIF(reg_isp,''),?)
         WHERE id=? AND (reg_location IS NULL OR reg_location='')`,
        [ip || null, meta.location, meta.country, meta.isp, user.id],
      );
    } catch { /* 补采失败不影响登录 */ }
  })();
}