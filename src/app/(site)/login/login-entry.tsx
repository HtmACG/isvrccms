'use client';
import * as React from 'react';
import { toast } from 'sonner';
import { useLoginDialog } from '@/components/site/login-dialog';
import { safeNext } from '@/lib/sanitize';

/* 登录已改为全局弹窗：/login 仅保留深链兼容（旧链接），就地唤起弹窗，不跳转首页 */
export default function LoginEntry() {
  const { openLogin } = useLoginDialog();
  React.useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const oe = sp.get('oauth_error');
    if (oe) toast.error(oe);
    openLogin(safeNext(sp.get('next')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}