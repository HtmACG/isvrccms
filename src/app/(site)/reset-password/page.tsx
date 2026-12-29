'use client';
import { CircleAlert } from 'lucide-react';
import { CircleCheck } from 'lucide-react';
import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, KeyRound, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { post } from '@/lib/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

/* 邮箱重置链接落地页：/reset-password#token=... 预检令牌后设置新密码 */
export default function ResetPasswordPage() {
  return (
    <React.Suspense fallback={<div className="page-wrap max-w-md py-8"><div className="card-surface p-6 text-xs text-muted-foreground">加载中…</div></div>}>
      <ResetPasswordInner />
    </React.Suspense>
  );
}

function ResetPasswordInner() {
  const [token, setToken] = React.useState('');
  const [state, setState] = React.useState<'checking' | 'ok' | 'bad' | 'done'>('checking');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [confirm, setConfirm] = React.useState('');
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get('token');
    if (!token) { setState('bad'); return; }
    setToken(token);
    post<{ valid: boolean; email: string }>('/auth/reset-link', { token, check: true })
      .then((d) => { setEmail(d.email || ''); setState('ok'); })
      .catch(() => setState('bad'));
  }, []);

  const submit = async () => {
    if (!password) return toast.error('请输入新密码');
    if (password !== confirm) return toast.error('两次输入的密码不一致');
    setLoading(true);
    try {
      await post('/auth/reset-link', { token, password });
      setState('done');
      toast.success('密码已重置，请重新登录');
    } catch (e) { toast.error((e as Error).message); }
    finally { setLoading(false); }
  };

  return (
    <div className="page-wrap max-w-md py-8">
      <div className="card-surface p-6">
        <div className="mb-4 flex items-center gap-2">
          <span className="grid size-9 place-items-center rounded-md bg-accent text-primary"><KeyRound className="size-4" /></span>
          <div>
            <h1 className="text-base font-bold">设置新密码</h1>
            <p className="text-xs text-muted-foreground">通过邮箱重置链接验证身份</p>
          </div>
        </div>
        {state === 'checking' ? (
          <p className="flex items-center gap-2 py-6 text-xs text-muted-foreground"><Loader2 className="size-4 animate-spin" />正在校验重置链接…</p>
        ) : state === 'bad' ? (
          <div className="space-y-3 py-2 text-center">
            <p className="text-sm text-muted-foreground"><CircleAlert aria-hidden className="mr-1.5 inline-block size-4" />重置链接无效或已过期</p>
            <Link href="/forgot-password" className="inline-block text-xs text-primary hover:underline">重新申请重置链接</Link>
          </div>
        ) : state === 'done' ? (
          <div className="space-y-3 py-2 text-center">
            <p className="text-sm font-medium text-emerald-600"><CircleCheck aria-hidden className="mr-1.5 inline-block size-4" />密码已重置成功</p>
            <Link href="/login" className="inline-block text-xs text-primary hover:underline">前往登录</Link>
          </div>
        ) : (
          <div className="space-y-2.5">
            {email ? <p className="text-xs text-muted-foreground">重置账号：{email}</p> : null}
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="新密码（至少 6 位）" />
            <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="确认新密码" />
            <Button className="w-full" onClick={submit} disabled={loading}>{loading ? <Loader2 className="animate-spin" /> : null}确认重置</Button>
            <Link href="/login" className="mt-1 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" />返回登录</Link>
          </div>
        )}
      </div>
    </div>
  );
}