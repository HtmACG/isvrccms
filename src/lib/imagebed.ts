import { getSettings, text, truthy } from './settings';
import { assertPublicUrl } from './safe-url';

export type ImagebedResult = { url: string; key?: string };

/** 是否走图床：启用开关 + 默认开关；storage=local/bed 可单次覆盖；视频始终本地 */
export async function imagebedTarget(force?: string | null): Promise<boolean> {
  const s = await getSettings();
  if (!truthy(s.imagebed_enable, false)) return false;
  if (force === 'local') return false;
  if (force === 'bed') return true;
  return truthy(s.imagebed_default, true);
}

/** Lsky Pro（node-lsky）兼容接口：POST {base}/api/v1/upload，表单字段 file，Bearer Token 鉴权 */
export async function uploadToImagebed(buffer: Buffer, filename: string, mime: string): Promise<ImagebedResult> {
  const s = await getSettings();
  const base = text(s.imagebed_url).trim().replace(/\/+$/, '');
  if (!base || !/^https?:\/\//.test(base)) throw new Error('图床地址未配置');
  // SSRF 防护：图床地址后台可配，禁止指向内网（运维加白 OUTBOUND_ALLOW_HOSTS 除外）
  await assertPublicUrl(base);
  const token = text(s.imagebed_token).trim();
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(buffer)], { type: mime || 'image/png' }), filename);
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${base}/api/v1/upload`, { method: 'POST', headers, body: form, signal: AbortSignal.timeout(20_000) });
  const json: any = await res.json().catch(() => null);
  if (!res.ok || !json?.status) throw new Error(String(json?.message || `图床返回 HTTP ${res.status}`));
  const url = String(json?.data?.links?.url || json?.data?.url || '');
  if (!url) throw new Error('图床未返回图片链接');
  return { url, key: typeof json?.data?.key === 'string' ? json.data.key : undefined };
}