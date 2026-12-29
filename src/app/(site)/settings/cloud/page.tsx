'use client';
import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, HardDrive } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { useLoginDialog } from '@/components/site/login-dialog';
import { CloudDrivePanel } from '@/components/site/cloud-drive';
import { SettingsPageSkeleton } from '@/components/skeletons';
import { isCreatorUser } from '@/lib/roles';
import { Button } from '@/components/ui/button';

/* 手机端：云盘页（仅认证创作者可用；桌面端在个人设置弹窗「云盘」里） */
export default function CloudDrivePage() {
  const { user, loading: authLoading } = useAuth();
  const { openLogin } = useLoginDialog();
  const askedLogin = React.useRef(false);
  React.useEffect(() => {
    if (authLoading || user) { if (user) askedLogin.current = false; return; }
    if (askedLogin.current) return;
    askedLogin.current = true;
    openLogin('/settings/cloud');
  }, [authLoading, openLogin, user]);
  const creator = isCreatorUser(user);
  return (
    <div className="page-wrap max-w-3xl py-4">
      <div className="mb-3 flex items-center gap-2"><Link href="/settings" className="card-surface rounded-md p-1.5"><ArrowLeft className="size-4" /></Link><h1 className="text-lg font-bold">云盘</h1></div>
      <div className="card-surface p-4">
        {!user ? (authLoading ? <SettingsPageSkeleton /> : <p className="text-xs text-muted-foreground">登录后可使用云盘。</p>) : creator ? <CloudDrivePanel /> : (
          <div className="flex flex-col items-center gap-2.5 py-8 text-center">
            <HardDrive className="size-8 text-muted-foreground" />
            <p className="text-[13px] font-medium">云盘仅对认证创作者开放</p>
            <p className="max-w-[320px] text-xs leading-5 text-muted-foreground">普通用户需先申请并通过创作者认证，之后即可上传自定义媒体并集中管理图片与视频。</p>
            <Button asChild size="sm"><Link href="/settings/creator">申请创作者认证</Link></Button>
          </div>
        )}
      </div>
    </div>
  );
}