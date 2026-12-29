'use client';
import { MailCheck } from 'lucide-react';
import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Eye, EyeOff, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/auth-provider';
import { useSite } from '@/components/site-provider';
import { api, post, ApiError } from '@/lib/client';
import { safeNext } from '@/lib/sanitize';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import type { User } from '@/lib/types';

/* 一站式认证弹窗：登录 / 注册 / 找回密码同一卡片内切换，不再跳转独立页面；
   /login、/register、/forgot-password 路由仅作为深链入口，就地唤起弹窗不跳转。
   发送邮箱验证码前必须输入图形验证码；注册邮箱验证按后台开关（默认开启）。 */
export type AuthView = 'login' | 'register' | 'forgot';
const LoginDialogCtx = React.createContext<{ open: boolean; openLogin: (next?: string, view?: AuthView) => void; closeLogin: () => void }>({ open: false, openLogin: () => undefined, closeLogin: () => undefined });
export const useLoginDialog = () => React.useContext(LoginDialogCtx);

const AUTH_ROUTES = ['/login', '/register', '/forgot-password'];

export function LoginDialogProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const [next, setNext] = React.useState('/');
  const [view, setView] = React.useState<AuthView>('login');
  const router = useRouter();
  const value = React.useMemo(() => {
    /* 关闭弹窗：若停留在认证深链路由（无实际页面内容），落到 next / 首页；其余页面就地关闭不跳转 */
    const dismiss = () => {
      setOpen(false);
      const p = window.location.pathname;
      if (AUTH_ROUTES.includes(p)) router.replace(next && !AUTH_ROUTES.includes(next) ? next : '/');
    };
    return {
      open,
      openLogin: (n?: string, v?: AuthView) => { setNext(safeNext(n ?? '/')); setView(v || 'login'); setOpen(true); },
      closeLogin: dismiss,
    };
  }, [open, next, router]);
  return (
    <LoginDialogCtx.Provider value={value}>
      {children}
      <Dialog open={open} onOpenChange={(v) => { if (!v) value.closeLogin(); }}>
        <DialogContent className="auth-sheet max-w-[400px] gap-0 p-6">
          {open ? <AuthCard next={next} view={view} setView={setView} close={value.closeLogin} /> : null}
        </DialogContent>
      </Dialog>
    </LoginDialogCtx.Provider>
  );
}

/* 图形验证码：按需加载、点击刷新、一次性消费 */
function useImageCaptcha(enabled: boolean) {
  const [captcha, setCaptcha] = React.useState<{ id: string; image: string } | null>(null);
  const [code, setCode] = React.useState('');
  const refresh = React.useCallback(() => { api<{ id: string; image: string }>('/auth/captcha').then(setCaptcha).catch(() => {}); }, []);
  React.useEffect(() => { if (enabled) refresh(); }, [enabled, refresh]);
  return { captcha, code, setCode, refresh };
}
type Captcha = ReturnType<typeof useImageCaptcha>;
function CaptchaRow({ cap }: { cap: Captcha }) {
  return (
    <div className="flex gap-2">
      <Input value={cap.code} onChange={(e) => cap.setCode(e.target.value)} placeholder="图形验证码" className="h-9" />
      <button type="button" onClick={cap.refresh} title="点击刷新" className="h-9 shrink-0 overflow-hidden rounded-md border border-border bg-muted px-1">
        {cap.captcha ? <img src={cap.captcha.image} alt="图形验证码" className="h-8 w-24 object-contain" /> : <span className="block h-8 w-24" />}
      </button>
    </div>
  );
}

function AuthCard({ next, view, setView, close }: { next: string; view: AuthView; setView: (v: AuthView) => void; close: () => void }) {
  const { user } = useAuth();
  const site = useSite();
  const router = useRouter();
  /* 登录 / 注册成功（或已登录时唤起）：关闭弹窗并落到 next */
  React.useEffect(() => {
    if (!user) return;
    close();
    const cur = window.location.pathname + window.location.search;
    if (next && next !== cur) router.replace(next);
  }, [user, next, close, router]);
  return (
    <>
      <div className="auth-heading text-center">
        {site?.site.logo ? <img src={site.site.logo} alt="" className="mx-auto h-10 w-auto max-w-[200px] object-contain" /> : <img className="mx-auto size-10 object-contain" src="/brand/small/mascot-head.webp" alt="" />}
        <DialogTitle className="mt-2 text-lg font-bold">{view === 'login' ? '欢迎回来' : view === 'register' ? `加入 ${site?.site.name || '社区'}` : '找回密码'}</DialogTitle>
        <DialogDescription className="mt-0.5 text-xs">{view === 'login' ? `登录 ${site?.site.name || '社区'}，继续你的创作` : view === 'register' ? '分享创作与日常，找到兴趣相投的人' : '通过注册邮箱重置密码'}</DialogDescription>
      </div>
      {view === 'login' ? <LoginView next={next} close={close} switchView={setView} /> : view === 'register' ? <RegisterView switchView={setView} /> : <ForgotView switchView={setView} />}
    </>
  );
}

function LoginView({ next, close, switchView }: { next: string; close: () => void; switchView: (v: AuthView) => void }) {
  const { login, setUser } = useAuth();
  const site = useSite();
  const [forceCaptcha, setForceCaptcha] = React.useState(false);
  const needCaptcha = Boolean(site?.features.captchaLogin) || forceCaptcha;
  const cap = useImageCaptcha(needCaptcha);
  const sendCap = useImageCaptcha(true);
  const [mode, setMode] = React.useState<'password' | 'code'>('password');
  const [username, setUsername] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [code, setCode] = React.useState('');
  const [countdown, setCountdown] = React.useState(0);
  const [sending, setSending] = React.useState(false);
  const [show, setShow] = React.useState(false);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    const t = window.setTimeout(() => {
      const u = username.trim();
      if (!u) { setForceCaptcha(false); return; }
      api<{ captchaRequired: boolean }>(`/auth/login-guard?username=${encodeURIComponent(u)}`).then((d) => setForceCaptcha(d.captchaRequired)).catch(() => {});
    }, 300);
    return () => window.clearTimeout(t);
  }, [username]);
  React.useEffect(() => {
    if (countdown <= 0) return;
    const t = window.setTimeout(() => setCountdown((n) => n - 1), 1000);
    return () => window.clearTimeout(t);
  }, [countdown]);

  const sendCode = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return toast.error('请输入正确的邮箱地址');
    if (!sendCap.code.trim()) return toast.error('请先输入图形验证码');
    setSending(true);
    try {
      const d = await post<{ sent: boolean; devCode?: string }>('/auth/login-code', { email: email.trim(), captchaId: sendCap.captcha?.id, captchaCode: sendCap.code.trim() });
      setCountdown(60);
      if (d.devCode) { setCode(d.devCode); toast.info(`邮件服务未配置，演示验证码：${d.devCode}`); }
      else toast.success('验证码已发送至邮箱');
    } catch (e) { toast.error((e as ApiError).message); }
    finally { setSending(false); sendCap.refresh(); sendCap.setCode(''); }
  };
  const doLogin = async () => {
    if (mode === 'code') {
      if (!code.trim()) return toast.error('请输入邮箱验证码');
      setLoading(true);
      try {
        const d = await post<{ user: User }>('/auth/login-code', { email: email.trim(), code: code.trim() });
        setUser(d.user); toast.success('登录成功');
      } catch (e) { toast.error((e as ApiError).message); }
      finally { setLoading(false); }
      return;
    }
    if (needCaptcha && !cap.code.trim()) return toast.error('请输入图形验证码');
    setLoading(true);
    try { await login(username.trim(), password, needCaptcha && cap.captcha ? { id: cap.captcha.id, code: cap.code.trim() } : undefined); toast.success('登录成功'); }
    catch (error) {
      const err = error as ApiError;
      toast.error(err.message);
      /* 密码错一次即就地展开图形验证码，不再附加阈值说明文案 */
      if (err.status === 401 || err.status === 428) setForceCaptcha(true);
      cap.refresh(); cap.setCode('');
    }
    finally { setLoading(false); }
  };
  const submit = (e: React.FormEvent) => { e.preventDefault(); void doLogin(); };
  return (
    <>
      <Tabs value={mode} onValueChange={(v) => setMode(v as any)} className="mt-4">
        <TabsList className="w-full"><TabsTrigger value="password" className="flex-1">密码登录</TabsTrigger>{site?.features.codeLogin !== false ? <TabsTrigger value="code" className="flex-1">验证码登录</TabsTrigger> : null}</TabsList>
      </Tabs>
      <form onSubmit={submit} className="mt-3 space-y-2.5">
        {mode === 'password' ? (
          <>
            <Input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="用户名 / 邮箱" autoComplete="username" />
            <div className="relative"><Input type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="密码" autoComplete="current-password" className="pr-11" /><button type="button" aria-label={show ? '隐藏密码' : '显示密码'} onClick={() => setShow((v) => !v)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">{show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button></div>
            {needCaptcha ? <CaptchaRow cap={cap} /> : null}
            <div className="flex items-center justify-between text-xs text-muted-foreground"><label className="flex items-center gap-1"><input type="checkbox" defaultChecked />记住密码</label><button type="button" onClick={() => switchView('forgot')} className="text-primary">忘记密码？</button></div>
          </>
        ) : (
          <>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="已绑定账号的邮箱" autoComplete="email" />
            <CaptchaRow cap={sendCap} />
            <div className="flex gap-2">
              <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="6 位邮箱验证码" className="h-9" inputMode="numeric" maxLength={6} />
              <Button type="button" variant="outline" className="h-9 shrink-0 px-3 text-xs" disabled={countdown > 0 || sending} onClick={sendCode}>{sending ? <Loader2 className="size-3.5 animate-spin" /> : null}{countdown > 0 ? `${countdown}s 后重发` : '获取验证码'}</Button>
            </div>
            <p className="text-xs text-muted-foreground">验证码 5 分钟内有效，仅用于登录已绑定邮箱的账号</p>
          </>
        )}
        <Button type="submit" className="w-full" disabled={loading}>{loading ? <Loader2 className="animate-spin" /> : null}登录</Button>
      </form>
      {site?.features.register !== false ? <p className="mt-3 text-center text-xs text-muted-foreground">还没有账号？<button type="button" onClick={() => switchView('register')} className="text-primary">立即注册</button></p> : null}
      {site?.features.oauthQq ? (<>
        <div className="mt-4 flex items-center gap-2 text-[10px] text-muted-foreground/70"><span className="h-px flex-1 bg-border" />其他登录方式<span className="h-px flex-1 bg-border" /></div>
        <div className="mt-3 grid grid-cols-1 gap-2">
          <a href={`/api/auth/oauth/qq/authorize?next=${encodeURIComponent(next)}`} onClick={close} className="flex h-9 items-center justify-center gap-1.5 rounded-md border border-border text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"><img src="/links/qq.png" alt="" className="size-4" />QQ 登录</a>
        </div>
      </>) : null}
      <p className="mt-3 text-center text-[10px] text-muted-foreground/70">登录即表示同意<Link href="/settings/agreement?tab=service" onClick={close} className="text-primary hover:underline">《服务协议与社区规则》</Link>和<Link href="/settings/agreement?tab=privacy" onClick={close} className="text-primary hover:underline">《隐私政策》</Link></p>
    </>
  );
}

function RegisterView({ switchView }: { switchView: (v: AuthView) => void }) {
  const { register } = useAuth();
  const { closeLogin } = useLoginDialog();
  const site = useSite();
  const needEmailCode = site?.features.registerEmailVerify !== false;
  const cap = useImageCaptcha(needEmailCode);
  const [form, setForm] = React.useState({ username: '', nickname: '', email: '', password: '', confirm: '', code: '' });
  const [countdown, setCountdown] = React.useState(0);
  const [sending, setSending] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  React.useEffect(() => {
    if (countdown <= 0) return;
    const t = window.setTimeout(() => setCountdown((n) => n - 1), 1000);
    return () => window.clearTimeout(t);
  }, [countdown]);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  const sendCode = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return toast.error('请输入正确的邮箱地址');
    if (!cap.code.trim()) return toast.error('请先输入图形验证码');
    setSending(true);
    try {
      const d = await post<{ sent: boolean; devCode?: string }>('/auth/login-code', { email: form.email.trim(), purpose: 'register', captchaId: cap.captcha?.id, captchaCode: cap.code.trim() });
      setCountdown(60);
      if (d.devCode) { setForm((f) => ({ ...f, code: d.devCode! })); toast.info(`邮件服务未配置，演示验证码：${d.devCode}`); }
      else toast.success('验证码已发送至邮箱');
    } catch (e) { toast.error((e as ApiError).message); }
    finally { setSending(false); cap.refresh(); cap.setCode(''); }
  };
  const doRegister = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return toast.error('请输入正确的邮箱地址');
    if (needEmailCode && !form.code.trim()) return toast.error('请输入邮箱验证码');
    if (form.password !== form.confirm) return toast.error('两次密码不一致');
    if (!/^[a-zA-Z0-9_]{3,24}$/.test(form.username)) return toast.error('用户名需为 3-24 位字母、数字或下划线');
    setLoading(true);
    try {
      const res = await register({ username: form.username, nickname: form.nickname || form.username, email: form.email.trim(), password: form.password, code: form.code.trim() });
      if (res.pending) { toast.success('注册成功，请等待管理员审核'); switchView('login'); }
      else toast.success('注册成功');
    }
    catch (error) { toast.error((error as Error).message); }
    finally { setLoading(false); }
  };
  const submit = (e: React.FormEvent) => { e.preventDefault(); void doRegister(); };
  return (
    <>
      {site?.features.register === false ? (
        <p className="mt-6 rounded-md border border-border bg-muted/40 px-4 py-6 text-center text-xs text-muted-foreground">注册暂未开放，请稍后再来。</p>
      ) : (
        <form onSubmit={submit} className="mt-4 space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5"><Input value={form.username} onChange={set('username')} placeholder="用户名" /><Input value={form.nickname} onChange={set('nickname')} placeholder="昵称" /></div>
          <Input type="email" value={form.email} onChange={set('email')} placeholder="邮箱（必填，用于验证与找回密码）" />
          {needEmailCode ? (
            <>
              <CaptchaRow cap={cap} />
              <div className="flex gap-2">
                <Input value={form.code} onChange={set('code')} placeholder="6 位邮箱验证码" className="h-9" inputMode="numeric" maxLength={6} />
                <Button type="button" variant="outline" className="h-9 shrink-0 px-3 text-xs" disabled={countdown > 0 || sending} onClick={sendCode}>{sending ? <Loader2 className="size-3.5 animate-spin" /> : null}{countdown > 0 ? `${countdown}s 后重发` : '获取验证码'}</Button>
              </div>
            </>
          ) : null}
          <Input type="password" value={form.password} onChange={set('password')} placeholder="密码" />
          <Input type="password" value={form.confirm} onChange={set('confirm')} placeholder="确认密码" />
          {site?.features.registerAudit ? <p className="text-xs text-muted-foreground">当前开启注册审核，创建账号后需管理员启用方可登录。</p> : null}
          <Button type="submit" className="w-full" disabled={loading}>{loading ? <Loader2 className="animate-spin" /> : null}创建账号</Button>
        </form>
      )}
      <p className="mt-3 text-center text-xs text-muted-foreground">已有账号？<button type="button" onClick={() => switchView('login')} className="text-primary">直接登录</button></p>
      <p className="mt-3 text-center text-[10px] leading-5 text-muted-foreground/70">注册即表示同意<Link href="/settings/agreement?tab=service" onClick={closeLogin} className="text-primary hover:underline">《服务协议与社区规则》</Link>和<Link href="/settings/agreement?tab=privacy" onClick={closeLogin} className="text-primary hover:underline">《隐私政策》</Link></p>
    </>
  );
}

function ForgotView({ switchView }: { switchView: (v: AuthView) => void }) {
  const cap = useImageCaptcha(true);
  const [email, setEmail] = React.useState('');
  const [sent, setSent] = React.useState(false);
  const [devLink, setDevLink] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const send = async () => {
    if (!email) return toast.error('请输入邮箱');
    if (!cap.code.trim()) return toast.error('请先输入图形验证码');
    setLoading(true);
    try {
      const data = await post<{ sent: boolean; devLink?: string }>('/auth/forgot-link', { email, captchaId: cap.captcha?.id, captchaCode: cap.code.trim() });
      setSent(true);
      if (data.devLink) { setDevLink(data.devLink); toast.info('邮件服务未配置，重置链接已显示'); }
      else toast.success('重置链接已发送，请查收邮箱');
    } catch (e) { toast.error((e as Error).message); }
    finally { setLoading(false); cap.refresh(); cap.setCode(''); }
  };
  return (
    <>
      <button type="button" onClick={() => switchView('login')} className="mt-3 inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"><ArrowLeft className="size-3.5" />返回登录</button>
      <div className="mt-3 space-y-2.5">
        <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="注册邮箱" disabled={sent} />
        {!sent ? <CaptchaRow cap={cap} /> : null}
        {sent ? (
          <div className="rounded-md border border-border bg-muted/40 px-3.5 py-3 text-xs leading-5 text-muted-foreground">
            <p className="font-medium text-foreground/80"><MailCheck aria-hidden className="mr-1.5 inline-block size-4" />重置链接已发送</p>
            <p className="mt-1">请查收注册邮箱，点击邮件中的链接跳转到改密页面设置新密码；链接 30 分钟内有效。</p>
            {devLink ? <a href={devLink} className="mt-2 inline-block text-primary hover:underline">邮件未配置：点此直接重置（开发调试）</a> : null}
            <button type="button" onClick={() => { setSent(false); setDevLink(''); }} className="mt-2 block text-xs text-muted-foreground hover:text-foreground">更换邮箱</button>
          </div>
        ) : (
          <Button className="w-full" onClick={send} disabled={loading}>{loading ? <Loader2 className="animate-spin" /> : null}发送重置链接</Button>
        )}
      </div>
    </>
  );
}