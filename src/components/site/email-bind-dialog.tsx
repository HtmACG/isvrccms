'use client';
import * as React from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api, patch, post } from '@/lib/client';
import type { User } from '@/lib/types';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * 邮箱绑定 / 更换弹窗：新邮箱 → 图形验证码 → 邮箱验证码 → 保存。
 * QQ 登录/注册用户（通常没有邮箱）可在这里绑定自己的 QQ 邮箱（QQ号@qq.com），
 * 绑定后可用于邮箱登录、找回密码和接收通知。发送验证码前后端都会校验邮箱未被其他账号占用。
 */
export function EmailBindDialog({
  open,
  onOpenChange,
  currentEmail,
  qqBound = false,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  currentEmail: string;
  qqBound?: boolean;
  onSaved: (email: string) => void;
}) {
  const [email, setEmail] = React.useState('');
  const [code, setCode] = React.useState('');
  const [capCode, setCapCode] = React.useState('');
  const [captcha, setCaptcha] = React.useState<{ id: string; image: string } | null>(null);
  const [sending, setSending] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [countdown, setCountdown] = React.useState(0);
  const boundEmail = String(currentEmail || '').trim().toLowerCase();
  const qqMode = qqBound && !boundEmail;

  const refreshCaptcha = React.useCallback(() => {
    api<{ id: string; image: string }>('/auth/captcha').then(setCaptcha).catch(() => {});
  }, []);

  React.useEffect(() => {
    if (!open) return;
    setEmail('');
    setCode('');
    setCapCode('');
    setCountdown(0);
    refreshCaptcha();
  }, [open, refreshCaptcha]);

  React.useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown((n) => n - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  const normalizedEmail = email.trim().toLowerCase();

  const sendCode = async () => {
    if (!EMAIL_RE.test(normalizedEmail) || normalizedEmail.length > 190) return toast.error('请输入正确的邮箱地址');
    if (normalizedEmail === boundEmail) return toast.error('新邮箱不能与当前邮箱相同');
    if (!capCode.trim()) return toast.error('请先输入图形验证码');
    setSending(true);
    try {
      const d = await post<{ sent: boolean; devCode?: string }>('/me/email/code', {
        email: normalizedEmail,
        captchaId: captcha?.id,
        captchaCode: capCode.trim(),
      });
      setCountdown(60);
      if (d.devCode) {
        setCode(d.devCode);
        toast.info(`邮件服务未配置，演示验证码：${d.devCode}`);
      } else {
        toast.success(qqMode ? `验证码已发送至 QQ 邮箱 ${normalizedEmail}` : `验证码已发送至 ${normalizedEmail}`);
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSending(false);
      setCapCode('');
      refreshCaptcha();
    }
  };

  const submit = async () => {
    if (!EMAIL_RE.test(normalizedEmail) || normalizedEmail.length > 190) return toast.error('请输入正确的邮箱地址');
    if (normalizedEmail === boundEmail) return toast.error('新邮箱不能与当前邮箱相同');
    if (!code.trim()) return toast.error('请输入邮箱验证码');
    setSaving(true);
    try {
      const updated = await patch<User>('/me/profile', { email: normalizedEmail, emailCode: code.trim() });
      toast.success(qqMode ? 'QQ 邮箱绑定成功' : boundEmail ? '邮箱已更换' : '邮箱绑定成功');
      onSaved(String(updated.email || normalizedEmail));
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{qqMode ? '绑定 QQ 邮箱' : boundEmail ? '更换邮箱' : '绑定邮箱'}</DialogTitle>
          <DialogDescription>
            {qqMode
              ? '使用 QQ 登录/注册的账号可以绑定你的 QQ 邮箱，绑定后可用于邮箱验证码登录、找回密码和接收通知'
              : boundEmail
                ? `当前绑定邮箱：${boundEmail}，更换后原邮箱将不再用于登录`
                : '绑定邮箱后可用于邮箱验证码登录、找回密码和接收通知'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Input
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={qqBound ? 'QQ号@qq.com' : 'name@example.com'}
            aria-label="新邮箱地址"
          />
          {qqBound && !boundEmail ? (
            <p className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-[11px] leading-relaxed text-sky-700 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-300">
              填写你的 QQ 邮箱（格式：QQ号@qq.com），我们会向该邮箱发送验证码，验证通过后完成绑定。
            </p>
          ) : null}
          <div className="space-y-2.5 border-t border-border pt-3">
            <div className="flex gap-2">
              <Input value={capCode} onChange={(e) => setCapCode(e.target.value)} placeholder="图形验证码" className="h-9" aria-label="图形验证码" />
              <button type="button" onClick={refreshCaptcha} title="点击刷新" className="h-9 shrink-0 overflow-hidden rounded-md border border-border bg-muted px-1">
                {captcha ? <img src={captcha.image} alt="图形验证码" className="h-8 w-24 object-contain" /> : <span className="block h-8 w-24" />}
              </button>
            </div>
            <div className="flex gap-2">
              <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="6 位邮箱验证码" className="h-9" inputMode="numeric" maxLength={6} aria-label="邮箱验证码" />
              <Button type="button" variant="outline" className="h-9 shrink-0 px-3 text-xs" disabled={countdown > 0 || sending} onClick={sendCode}>
                {sending ? <Loader2 className="size-3.5 animate-spin" /> : null}{countdown > 0 ? `${countdown}s 后重发` : '获取验证码'}
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">验证码 10 分钟内有效，将发送至上方填写的新邮箱</p>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>取消</Button>
          <Button onClick={submit} disabled={saving || !normalizedEmail || !code.trim()}>{saving ? '保存中…' : qqMode ? '绑定 QQ 邮箱' : '确认绑定'}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}