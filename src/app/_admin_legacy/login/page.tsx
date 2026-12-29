'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, LockKeyhole, ShieldCheck, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/auth-provider';
import { useSite } from '@/components/site-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, ApiError } from '@/lib/client';

export default function AdminLoginPage() {
  const router = useRouter();
  const { setUser, user } = useAuth();
  const site = useSite();
  const [form, setForm] = React.useState({ username: '', password: '', captchaCode: '' });
  const [captcha, setCaptcha] = React.useState<{ id: string; image: string } | null>(null);
  const [forceCaptcha, setForceCaptcha] = React.useState(false);
  const needCaptcha = Boolean(site?.features.captchaLogin) || forceCaptcha;
  const [loading, setLoading] = React.useState(false);
  const loadCaptcha = () => api<{ id: string; image: string }>('/auth/captcha').then(setCaptcha).catch(() => {});
  React.useEffect(() => { if (needCaptcha) loadCaptcha(); }, [needCaptcha]);
  React.useEffect(() => {
    const t = window.setTimeout(() => {
      const u = form.username.trim();
      if (!u) { setForceCaptcha(false); return; }
      api<{ captchaRequired: boolean }>(`/auth/login-guard?username=${encodeURIComponent(u)}`).then((d) => setForceCaptcha(d.captchaRequired)).catch(() => {});
    }, 300);
    return () => window.clearTimeout(t);
  }, [form.username]);
  React.useEffect(() => { if (user && (['super', 'admin'].includes(user.role) || user.admin_role_id)) router.replace('/admin'); }, [user, router]);
  const doLogin = async () => {
    if (needCaptcha && !form.captchaCode.trim()) return toast.error('请输入图形验证码');
    setLoading(true);
    try {
      const data = await api<{ user: any }>('/admin/login', { method: 'POST', body: { ...form, captchaId: captcha?.id, captchaCode: form.captchaCode } });
      setUser(data.user); toast.success('登录成功'); router.replace('/admin');
    } catch (error) {
      const err = error as ApiError;
      toast.error(err.message);
      if (err.status === 428) setForceCaptcha(true);
      loadCaptcha();
    }
    finally { setLoading(false); }
  };
  const submit = (e: React.FormEvent) => { e.preventDefault(); void doLogin(); };
  return (
    <div className="grid min-h-dvh place-items-center bg-background p-4">
      <div className="w-full max-w-[400px] rounded-lg border border-border bg-card p-7 shadow-sm">
        <div className="mb-6 text-center">
          <img src="/brand/mascot-head.png" alt="" className="mx-auto mb-3 h-16 w-auto" />
          {site?.site.logo ? <img src={site.site.logo} alt="" className="mx-auto size-11" /> : <div className="mx-auto grid size-11 place-items-center rounded-md bg-admin text-lg font-bold text-white">F</div>}
          <h1 className="mt-3 text-xl font-bold">管理员登录</h1>
          <p className="mt-1 text-xs text-muted-foreground">内容与社区管理控制台 · 仅限授权人员访问</p>
        </div>
        <form onSubmit={submit} className="space-y-3">
          <div className="relative"><UserRound className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} placeholder="管理员账号" className="h-10 pl-9" autoComplete="username" /></div>
          <div className="relative"><LockKeyhole className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="密码" className="h-10 pl-9" autoComplete="current-password" /></div>
          {forceCaptcha ? <p className="text-[11px] text-rose-500">密码错误次数已达策略阈值，请完成图形验证后登录</p> : null}
          {needCaptcha ? <div className="flex gap-2"><Input value={form.captchaCode} onChange={(e) => setForm({ ...form, captchaCode: e.target.value })} placeholder="图形验证码" className="h-10" /><button type="button" onClick={loadCaptcha} className="h-10 overflow-hidden rounded-md border border-border bg-muted px-2">{captcha ? <img src={captcha.image} alt="captcha" className="h-8 w-24 object-contain" /> : <span className="block h-8 w-24" />}</button></div> : null}
          <Button type="submit" variant="admin" className="h-10 w-full" disabled={loading}>{loading ? <Loader2 className="animate-spin" /> : <ShieldCheck />}登录后台</Button>
        </form>
        <p className="mt-5 text-center text-[10px] text-muted-foreground">登录行为将被记录。如忘记密码，请联系超级管理员。</p>
      </div>
    </div>
  );
}