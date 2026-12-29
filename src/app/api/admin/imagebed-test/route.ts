import type { NextRequest } from 'next/server';
import { requireSuper, fail, ok, ApiError } from '@/lib/http';
import { getSettings, text } from '@/lib/settings';
import { audit } from '@/lib/audit';
import { assertPublicUrl } from '@/lib/safe-url';

export const dynamic = 'force-dynamic';

/** 图床连通性测试：只读探测（Token 走 profile，游客走 strategies），不写入图片 */
export async function POST(request: NextRequest) {
  try {
    const admin = await requireSuper(request);
    const s = await getSettings();
    const base = text(s.imagebed_url).trim().replace(/\/+$/, '');
    if (!base) throw new ApiError(400, '请先填写图床地址', 'bad_request');
    if (!/^https?:\/\//.test(base)) throw new ApiError(400, '图床地址需以 http/https 开头', 'bad_request');
    // SSRF 防护：与图床上传同口径校验出站地址
    try { await assertPublicUrl(base); } catch (e) {
      throw new ApiError(400, e instanceof Error ? e.message : '图床地址不允许访问', 'bad_request');
    }
    const token = text(s.imagebed_token).trim();
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${base}${token ? '/api/v1/profile' : '/api/v1/strategies'}`, { headers, signal: AbortSignal.timeout(10_000) });
    const json: any = await res.json().catch(() => null);
    if (!res.ok || json?.status === false) throw new ApiError(502, `图床返回异常（HTTP ${res.status}）：${String(json?.message || '').slice(0, 200)}`, 'imagebed_error');
    await audit(request, admin.id, 'settings.imagebed_test', 'settings', undefined, { mode: token ? 'token' : 'guest', ok: true });
    return ok({ mode: token ? 'token' : 'guest' }, '图床连接成功');
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') return fail(new ApiError(504, '图床响应超时（10 秒）', 'imagebed_timeout'));
    if (error instanceof ApiError) return fail(error);
    return fail(new ApiError(502, `图床不可达：${error instanceof Error ? error.message.slice(0, 200) : '未知错误'}`, 'imagebed_unreachable'));
  }
}