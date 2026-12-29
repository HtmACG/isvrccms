import { ListPageSkeleton } from '@/components/skeletons';

/** 站点路由级加载骨架：刷新 / 跳转时先占位，避免内容区高度塌陷 */
export default function SiteLoading() {
  return <ListPageSkeleton />;
}
