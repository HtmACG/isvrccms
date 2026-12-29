import { getSettings, text } from './settings';
import { ApiError } from './http';
import { assertPublicUrl } from './safe-url';

/**
 * 阿里云市场「身份证实名认证（二要素）」核验
 * 默认对接：https://market.aliyun.com/apimarket/detail/cmapi025518
 * 调用地址 https://idenauthen.market.alicloudapi.com/idenAuthentication，APPCODE 简单认证
 * 后台「站点设置 → 实名认证」可配置 AppCode 与接口地址（兼容市场同类二要素产品）
 */
const DEFAULT_URL = 'https://idenauthen.market.alicloudapi.com/idenAuthentication';

/** 身份证号本地预校验（18 位 + 校验位），避免无效号码浪费付费调用次数 */
export function validIdNo(idNo: string): boolean {
  const s = String(idNo || '').trim().toUpperCase();
  if (!/^\d{17}[\dX]$/.test(s)) return false;
  const w = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const codes = ['1', '0', 'X', '9', '8', '7', '6', '5', '4', '3', '2'];
  let sum = 0;
  for (let i = 0; i < 17; i++) sum += Number(s[i]) * w[i];
  return codes[sum % 11] === s[17];
}

export interface VerifyResult { pass: boolean; message: string }

export async function aliyunVerifyIdCard(realName: string, idNo: string): Promise<VerifyResult> {
  const s = await getSettings();
  const appcode = text(s.realname_aliyun_appcode).trim();
  if (!appcode) throw new ApiError(503, '阿里云实名认证未配置 AppCode，请联系管理员在后台完成配置', 'not_configured');
  const url = text(s.realname_aliyun_api_url).trim() || DEFAULT_URL;
  // SSRF 防护：接口地址后台可配，禁止把姓名/身份证号发往内网地址
  try { await assertPublicUrl(url); } catch { throw new ApiError(503, '实名认证接口地址不安全或无法解析，请检查后台配置', 'unsafe_url'); }

  // 不同市场产品的参数名差异：默认 name/idNo；fenxiao Idcheck 系列为 realName/cardNo
  const params: Record<string, string> = /Idcheck|fenxiao/i.test(url) ? { realName, cardNo: idNo } : { name: realName, idNo };
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `APPCODE ${appcode}`, 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
      body: new URLSearchParams(params),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new ApiError(502, '阿里云实名认证接口连接失败，请稍后重试', 'aliyun_unreachable');
  }
  if (res.status === 401 || res.status === 403) throw new ApiError(502, '阿里云认证失败：AppCode 无效或套餐余量不足', 'aliyun_auth');
  const data: any = await res.json().catch(() => null);
  if (!data || typeof data !== 'object') throw new ApiError(502, '阿里云认证接口返回异常，请稍后重试', 'aliyun_bad_response');

  // 1) 默认产品：respCode '0000' 表示一致
  if (data.respCode !== undefined) {
    const pass = String(data.respCode) === '0000';
    return { pass, message: pass ? '姓名与身份证号一致' : String(data.respMessage || '姓名与身份证号不一致') };
  }
  // 2) error_code + result.res：1 一致 2 不一致（聚合风格）
  if (data.error_code !== undefined) {
    if (Number(data.error_code) !== 0) throw new ApiError(502, `阿里云认证接口错误：${data.reason || data.error_code}`, 'aliyun_error');
    const r = Number(data.result?.res ?? data.result?.status ?? NaN);
    if (r === 1) return { pass: true, message: '姓名与身份证号一致' };
    if (r === 2) return { pass: false, message: '姓名与身份证号不一致' };
  }
  // 3) code=200 + data.result/state：0 或 '0' 一致（部分产品），或 bizCode/pass 布尔
  const inner = data.data ?? data.result ?? data;
  if (inner && typeof inner === 'object') {
    if (inner.pass === true || inner.passed === true || inner.bizCode === '0000') return { pass: true, message: '姓名与身份证号一致' };
    if (inner.pass === false || inner.passed === false) return { pass: false, message: String(inner.message || '姓名与身份证号不一致') };
    const r = inner.result ?? inner.state ?? inner.status;
    if (r !== undefined && ['0', '1'].includes(String(r))) {
      // result=0 一致（常见）；state=1 一致（部分产品用 1 表示匹配）
      const pass = inner.result !== undefined ? String(r) === '0' : String(r) === '1';
      return { pass, message: pass ? '姓名与身份证号一致' : String(inner.message || inner.msg || '姓名与身份证号不一致') };
    }
  }
  throw new ApiError(502, `阿里云认证接口返回无法识别：${JSON.stringify(data).slice(0, 160)}`, 'aliyun_unknown_format');
}