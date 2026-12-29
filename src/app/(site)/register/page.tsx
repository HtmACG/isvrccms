'use client';
import * as React from 'react';
import { useLoginDialog } from '@/components/site/login-dialog';
import { safeNext } from '@/lib/sanitize';

/* 注册已并入一站式认证弹窗：/register 仅保留深链兼容，就地唤起注册视图，不跳转首页 */
export default function RegisterEntry() {
  const { openLogin } = useLoginDialog();
  React.useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    openLogin(safeNext(sp.get('next')), 'register');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}