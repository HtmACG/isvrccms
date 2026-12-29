import { ArticlesPageSkeleton } from '@/components/skeletons';

/** 博客文章页路由级骨架：与真实页面同布局同尺寸，刷新 / 跳转时不再跳变 */
export default function ArticlesLoading() {
  return <ArticlesPageSkeleton />;
}