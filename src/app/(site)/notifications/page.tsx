'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { usePages } from '@/components/use-pages';
import { NotifyPageSkeleton } from '@/components/skeletons';

/**
 * 消息中心已并入消息页（/chat 的「通知」标签）。
 * 旧路由保留为兼容跳转：收藏、历史通知链接、外部引用仍可达，
 * 目标地址走后台「页面管理」配置，管理员改过消息页路径也能正确落地。
 */
export default function NotificationsPage() {
  const router = useRouter();
  const pages = usePages();
  const href = pages.href('chat');
  React.useEffect(() => {
    router.replace(`${href}?tab=notification`);
  }, [router, href]);
  return <NotifyPageSkeleton />;
}