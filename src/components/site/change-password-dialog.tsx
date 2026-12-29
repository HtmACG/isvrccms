'use client';
import * as React from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api, patch, post } from '@/lib/client';

const EMPTY = { currentPassword: '', newPassword: '', confirm: '', emailCode: '' };

function maskEmail(email: string) {
  const [name, domain] = email.split('@');
  if (!domain) return email;
  return `${name.slice(0, Math.min(2, name.length))}***@${domain}`;
}

/**
 * 修改密码弹窗：当前密码 + 新密码 + 绑定邮箱验证码。
 * 发送邮箱验证码前必须输入图形验证码（与登录/找回密码同口径），验证码 10 分钟有效、60 秒重发间隔。
 */
export function ChangePasswordDialog({ open, onOpenChange, email }: { open: boolean; onOpenChange: (v: boolean) => void; email: string }) {
  const [form, setForm] = React.useState(EMPTY);
  const [saving, setSaving] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const [countdown, setCountdown] = React.useState(0);
  const [captcha, setCaptcha] = React.useState<{ id: string; image: string } | null>(null);
  const [capCode, setCapCode] = React.useState('');
  const boundEmail = String(email || '').trim().toLowerCase();

  const refreshCaptcha = React.useCallback(() => {
    api<{ id: string; image: string }>('/auth/captcha').then(setCaptcha).catch(() => {});
  }, []);

  React.useEffect(() => {
    if (!open) { setForm(EMPTY); setCountdown(0); setCapCode(''); return; }
    refreshCaptcha();
  }, [open, refreshCaptcha]);

  React.useEffect(() => {
    if (countdown <= 0) return;
    const t = window.setTimeout(() => setCountdown((n) => n - 1), 1000);
    return () => window.clearTimeout(t);
  }, [countdown]);

  const set = (k: keyof typeof EMPTY, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const sendCode = async () => {
    if (!boundEmail) return toast.error('账号未绑定邮箱，无法发送验证码');
    if (!capCode.trim()) return toast.error('请先输入图形验证码');
    setSending(true);
    try {
      const d = await post<{ sent: boolean; devCode?: string }>('/me/password/code', { captchaId: captcha?.id, captchaCode: capCode.trim() });
      setCountdown(60);
      if (d.devCode) {
        setForm((f) => ({ ...f, emailCode: d.devCode! }));
        toast.info(`邮件服务未配置，演示验证码：${d.devCode}`);
      } else toast.success('验证码已发送至邮箱');
    } catch (e) { toast.error((e as Error).message); }
    finally { setSending(false); refreshCaptcha(); setCapCode(''); }
  };

  const submit = async () => {
    if (!form.currentPassword) return toast.error('请输入当前密码');
    if (!form.newPassword) return toast.error('请输入新密码');
    if (form.newPassword !== form.confirm) return toast.error('两次新密码不一致');
    if (!form.emailCode.trim()) return toast.error('请输入邮箱验证码');
    setSaving(true);
    try {
      await patch('/me/password', { currentPassword: form.currentPassword, newPassword: form.newPassword, emailCode: form.emailCode.trim() });
      toast.success('密码已修改');
      onOpenChange(false);
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>修改密码</DialogTitle>
          <DialogDescription>修改登录密码需验证当前密码与绑定邮箱</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Input type="password" placeholder="当前密码" autoComplete="current-password" value={form.currentPassword} onChange={(e) => set('currentPassword', e.target.value)} />
          <Input type="password" placeholder="新密码（至少 6 位）" autoComplete="new-password" value={form.newPassword} onChange={(e) => set('newPassword', e.target.value)} />
          <Input type="password" placeholder="确认新密码" autoComplete="new-password" value={form.confirm} onChange={(e) => set('confirm', e.target.value)} />
          <div className="space-y-2.5 border-t border-border pt-3">
            <p className="text-xs text-muted-foreground">邮箱验证 <span className="font-medium text-foreground">{boundEmail ? maskEmail(boundEmail) : '未绑定邮箱'}</span></p>
            {boundEmail ? (<>
              <div className="flex gap-2">
                <Input value={capCode} onChange={(e) => setCapCode(e.target.value)} placeholder="图形验证码" className="h-9" />
                <button type="button" onClick={refreshCaptcha} title="点击刷新" className="h-9 shrink-0 overflow-hidden rounded-md border border-border bg-muted px-1">
                  {captcha ? <img src={captcha.image} alt="图形验证码" className="h-8 w-24 object-contain" /> : <span className="block h-8 w-24" />}
                </button>
              </div>
              <div className="flex gap-2">
                <Input value={form.emailCode} onChange={(e) => set('emailCode', e.target.value)} placeholder="6 位邮箱验证码" className="h-9" inputMode="numeric" maxLength={6} />
                <Button type="button" variant="outline" className="h-9 shrink-0 px-3 text-xs" disabled={countdown > 0 || sending} onClick={sendCode}>
                  {sending ? <Loader2 className="size-3.5 animate-spin" /> : null}{countdown > 0 ? `${countdown}s 后重发` : '获取验证码'}
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground">验证码 10 分钟内有效，将发送至账号绑定邮箱</p>
            </>) : (
              <p className="text-xs text-rose-500">当前账号未绑定邮箱，暂时无法修改密码。</p>
            )}
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>取消</Button>
          <Button onClick={submit} disabled={saving || !boundEmail}>{saving ? '提交中…' : '确认修改'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}