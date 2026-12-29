import { redirect } from 'next/navigation';
import LoginEntry from './login-entry';

export const dynamic = 'force-dynamic';

/**
 * 登录入口：
 * - 普通 /login 深链由客户端组件唤起登录弹窗（保留 oauth_error 提示）；
 * - QQ 互联后台登记的网站回调域为 https://www.htmacg.com/login 时，QQ 会把 code/state
 *   回跳到本页，这里在服务端原样转发到 /api/auth/oauth/qq/callback 完成校验与登录。
 */
export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const pick = (key: string) => {
    const v = sp[key];
    return typeof v === 'string' ? v : Array.isArray(v) ? v[0] || '' : '';
  };
  const code = pick('code');
  const state = pick('state');
  const error = pick('error');
  if (code || state || error) {
    const qs = new URLSearchParams();
    for (const key of ['code', 'state', 'error', 'error_description']) {
      const v = pick(key);
      if (v) qs.set(key, v);
    }
    redirect(`/api/auth/oauth/qq/callback?${qs.toString()}`);
  }
  return <LoginEntry />;
}