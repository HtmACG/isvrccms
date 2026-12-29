import type { Metadata } from 'next';
import { HomeSwitch } from '@/components/site/home-switch';

/**
 * 站点根路径。
 *
 * 内容由后台「页面管理 → 站点首页」决定：默认是社区聚合流，把「图文」设为首页后
 * 打开 / 直接就是图文瀑布流（URL 仍然是 /，不跳转）。
 * 具体分支见 components/site/home-switch.tsx。
 */
export const metadata: Metadata = {
  alternates: { canonical: '/' },
};

export default function HomePage() {
  return <HomeSwitch />;
}
