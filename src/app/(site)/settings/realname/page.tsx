'use client';
import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/auth-provider';
import { useLoginDialog } from '@/components/site/login-dialog';
import { useSite } from '@/components/site-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, post } from '@/lib/client';

export default function RealnamePage() {
  const { user, loading: authLoading } = useAuth();
  const { openLogin } = useLoginDialog();
  const site = useSite();
  const [data, setData] = React.useState<any>(null);
  const [form, setForm] = React.useState({ real_name: '', id_no: '', contact: '' });
  const [loading, setLoading] = React.useState(false);
  React.useEffect(() => { if (user) api('/me/realname').then(setData).catch(() => {}); }, [user]);
  // 需登录页面：未登录直接唤起登录弹窗，页内不再放登录按钮
  const askedLogin = React.useRef(false);
  React.useEffect(() => {
    if (authLoading || user) { if (user) askedLogin.current = false; return; }
    if (askedLogin.current) return;
    askedLogin.current = true;
    openLogin('/settings/realname');
  }, [authLoading, openLogin, user]);
  const submit = async () => {
    setLoading(true);
    try {
      const d = await post<{ id: number; status?: string }>('/me/realname', form);
      toast.success(d?.status === 'approved' ? '实名认证已通过' : '已提交，等待审核');
      const latest = await api('/me/realname'); setData(latest);
    }
    catch (e) { toast.error((e as Error).message); }
    finally { setLoading(false); }
  };
  return (
    <div className="page-wrap max-w-2xl py-4">
      <div className="mb-3 flex items-center gap-2"><Link href="/settings" className="card-surface rounded-md p-1.5"><ArrowLeft className="size-4" /></Link><h1 className="text-lg font-bold">实名认证</h1></div>
      <div className="card-surface p-5">
        <div className="flex items-center gap-3 rounded-md bg-admin-soft p-3 text-admin"><ShieldCheck className="size-5" /><p className="text-xs leading-5">{site?.features.realnameAuto ? '本站已接入阿里云实名认证，提交后自动核验姓名与身份证号，核验一致即时通过。实名信息仅用于身份核验，平台严格加密保存，不会公开展示。' : '实名信息仅用于身份核验，平台将严格加密保存，不会公开展示。'}</p></div>
        {!user ? <p className="mt-4 text-xs text-muted-foreground">登录后可提交实名认证。</p> : !site?.features.realname ? <p className="mt-4 text-xs text-muted-foreground">平台暂未开放实名认证。</p> : data ? (
          <div className="mt-4 space-y-2 text-xs"><p>状态：<b>{data.status === 'approved' ? '已认证' : data.status === 'pending' ? '审核中' : data.status === 'rejected' ? '未通过' : data.status}</b></p><p>姓名：{data.real_name}</p><p>证件号：{data.id_no_masked}</p>{data.reject_reason ? <p className="text-red-500">原因：{data.reject_reason}</p> : null}{data.status === 'rejected' ? <Button size="sm" onClick={() => setData(null)}>重新提交</Button> : null}</div>
        ) : (
          <div className="mt-4 space-y-3"><Input placeholder="真实姓名" value={form.real_name} onChange={(e) => setForm({ ...form, real_name: e.target.value })} /><Input placeholder="身份证号" value={form.id_no} onChange={(e) => setForm({ ...form, id_no: e.target.value })} /><Input placeholder="联系方式（选填）" value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} /><Button onClick={submit} disabled={loading}>提交认证</Button></div>
        )}
      </div>
    </div>
  );
}
