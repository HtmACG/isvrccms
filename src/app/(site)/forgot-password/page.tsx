'use client';
import * as React from 'react';
import { useLoginDialog } from '@/components/site/login-dialog';

/* 找回密码已并入一站式认证弹窗：/forgot-password 仅保留深链兼容，就地唤起找回视图，不跳转首页 */
export default function ForgotPasswordEntry() {
  const { openLogin } = useLoginDialog();
  React.useEffect(() => {
    openLogin('/', 'forgot');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}