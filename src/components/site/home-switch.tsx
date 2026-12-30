'use client';
import * as React from 'react';
import { usePages } from '@/components/use-pages';
import dynamic from 'next/dynamic';
import { HomeFeed } from './home-feed';

const ExplorePage = dynamic(() => import('./explore-page').then(m => m.ExplorePage));
const ArticlesPage = dynamic(() => import('./articles-page').then(m => m.ArticlesPage));

/**
 * 站点根路径的渲染分支。
 *
 * 后台「页面管理 → 站点首页」把图文设成首页时，访客打开 / 应该直接看到图文瀑布流，
 * 而不是社区聚合流。做法是把几种首页内容都挂在根路由下按配置切换：
 * - /        → 按 home 配置渲染（社区流 / 图文 / 文章 / …）
 * - /explore → 永远是图文页（middleware 会把它改写到自定义路径）
 *
 * 为什么不直接把 / 重定向到 /explore：那样访客地址栏会变，而且 /explore 是可被禁用的页面，
 * 一旦禁用它，首页就彻底打不开了。这里只换内容不动 URL，分享链接和 SEO 都更稳。
 */
export function HomeSwitch() {
  const pages = usePages();

  switch (pages.home) {
    case 'explore':
      return <ExplorePage />;
    case 'articles':
      return <ArticlesPage />;
    case 'videos':
      // 视频频道本身是通用列表组件，参数与 /videos 路由保持完全一致
      return <LazyChannel kind="videos" />;
    case 'bottle':
      return <LazyChannel kind="bottle" />;
    default:
      return <HomeFeed />;
  }
}

/** 低频首页形态（视频 / 留言墙）按需加载，避免社区流首页白背一份代码 */
function LazyChannel({ kind }: { kind: 'videos' | 'bottle' }) {
  const [node, setNode] = React.useState<React.ReactNode>(null);
  React.useEffect(() => {
    let alive = true;
    if (kind === 'videos') {
      import('@/components/content-list')
        .then((m) => { if (alive) setNode(<m.ContentListPage type="video" mode="video" title="视频" description="社区视频内容合集" blockPage="videos" />); })
        .catch(() => undefined);
    } else {
      import('@/app/(site)/bottle/page')
        .then((m) => { if (alive) setNode(React.createElement(m.default)); })
        .catch(() => undefined);
    }
    return () => { alive = false; };
  }, [kind]);
  return <>{node ?? <div className="page-wrap py-10"><div className="mx-auto h-24 w-full max-w-md animate-pulse rounded-lg bg-muted" /></div>}</>;
}
