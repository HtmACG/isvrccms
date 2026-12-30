'use client';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { useLoginDialog } from '@/components/site/login-dialog';
import { CreatorCertPanel } from '@/components/site/creator-cert-panel';
import { Button } from '@/components/ui/button';

export default function CreatorCertPage() {
  const { user, loading } = useAuth();
  const { openLogin } = useLoginDialog();
  return (
    <div className="page-wrap max-w-3xl py-3">
      <Link href="/settings" className="mb-2 inline-flex min-h-9 items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />返回个人设置
      </Link>
      <section className="relative isolate flex min-h-36 items-center overflow-hidden rounded-xl bg-[#dfedf7] px-4 py-6 text-[#163655] sm:min-h-48 sm:px-8 dark:bg-[#243d56] dark:text-white">
        <div className="w-[58%]">
          <h1 className="text-xl font-semibold tracking-wide sm:text-3xl">创作者认证</h1>
          <p className="mt-2 max-w-64 text-sm leading-relaxed opacity-80">完成认证和实名后，即可使用创作者云盘和专属徽标。</p>
        </div>
        <img src="/brand/small/frame-v1.webp" alt="" aria-hidden="true" decoding="async"
          className="site-mascot pointer-events-none absolute bottom-0 right-[3%] h-[96%] w-[36%] select-none object-contain object-bottom sm:right-[6%]" />
      </section>
      <div className="card-surface mt-3 p-4 sm:p-6">
        {user ? <CreatorCertPanel key={user.id} userId={user.id} /> : !loading &&
          <Button size="sm" onClick={() => openLogin('/settings/creator')}>登录后申请</Button>}
      </div>
    </div>
  );
}
