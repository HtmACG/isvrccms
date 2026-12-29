export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

let csrf: Promise<string> | undefined;
function csrfToken() {
  return csrf ??= fetch("/api/auth/csrf", { credentials: "same-origin", cache: "no-store" })
    .then(async response => {
      const { token } = await response.json();
      if (!response.ok || !/^[a-f0-9]{64}$/.test(token)) throw new Error("请求验证失败");
      return token as string;
    })
    .catch(error => {
      csrf = undefined;
      throw error;
    });
}

export async function apiFetch(path: string, init: RequestInit) {
  if (!/^\/api\//.test(path)) throw new Error('接口地址无效');
  if (/^(GET|HEAD|OPTIONS)$/i.test(init.method || 'GET')) return fetch(path, init);
  const headers = new Headers(init.headers);
  headers.set('X-CSRF-Token', await csrfToken());
  const response = await fetch(path, { ...init, headers });
  if (response.status === 403) csrf = undefined;
  return response;
}

type ApiInit = Omit<RequestInit, 'body'> & { body?: unknown };

export async function api<T>(path: string, init: ApiInit = {}): Promise<T> {
  const { body, headers, ...rest } = init;
  const res = await apiFetch(`/api${path}`, {
    ...rest,
    credentials: 'include',
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body !== undefined ? (JSON.stringify(body) as BodyInit) : undefined,
  });
  const text = await res.text();
  let payload: { code?: number; message?: string; data?: T } | null = null;
  try { payload = text ? JSON.parse(text) : null; } catch { payload = null; }
  if (!res.ok) throw new ApiError(payload?.message || `请求失败（${res.status}）`, res.status);
  return (payload?.data ?? null) as T;
}

export const post = <T>(path: string, body?: unknown) => api<T>(path, { method: 'POST', body });
export const patch = <T>(path: string, body?: unknown) => api<T>(path, { method: 'PATCH', body });
export const del = <T>(path: string) => api<T>(path, { method: 'DELETE' });