import { cookies, headers } from 'next/headers';
import { QueryClient, dehydrate, HydrationBoundary } from '@tanstack/react-query';
import { COOKIE_NAME } from '@/lib/auth';
import { siteData, type Params } from '@/lib/seo';
import { listContent } from '@/lib/content-list';
import { loadHome } from '@/lib/home';
import { publicBoards, pageBanners } from '@/lib/public-widgets';

// Seed the existing queries only on a direct guest visit. A client navigation
// reuses its own query cache. Private lists always go through the session API.
export async function PublicList({route,params,slug='',children}: {
  route:'home'|'articles'|'videos'|'explore'|'category'|'tag';
  params:Params['searchParams']; slug?:string; children:React.ReactNode;
}) {
  const [jar,request,search,init] = await Promise.all([cookies(),headers(),params,siteData()]);
  if (jar.has(COOKIE_NAME) || request.get('authorization') || request.get('rsc') ||
      !init.site.status || init.pages.items[route]?.enabled === false ||
      Object.keys(search).some(k => k !== 'page')) return children;
  const channel = route === 'home' ? init.pages.home : route;
  const page = Number(search.page || 1);
  if (!Number.isInteger(page) || page < 1 || page > 100 || channel === 'bottle') return children;
  const client = new QueryClient();
  const seed = (queryKey: unknown[], queryFn: () => Promise<unknown>) => client.prefetchQuery({queryKey,queryFn});
  const list = (type:string,limit:number,sort='latest') => {
    const url = new URL('http://localhost/api/contents');
    url.search = new URLSearchParams({type,limit:String(limit),sort,page:String(page)}).toString();
    if (slug) url.searchParams.set(channel,slug);
    return listContent(url,null);
  };
  if (channel === 'home') {
    if (page !== 1) return children;
    await Promise.all([
      seed(['home'],()=>loadHome(true)),
      seed(['forum-boards',undefined],async()=> (await publicBoards()).map(b=>({...b,subscribed:false}))),
      seed(['home-feed','latest','',false,undefined],async()=>({pages:[await list('all',10)],pageParams:[1]})),
    ]);
  } else if (channel === 'articles' || channel === 'explore') {
    const articles = channel === 'articles';
    await Promise.all([
      seed(articles ? ['articles-list','hot','',page,0] : ['explore-works','',page,0],
        ()=>articles ? list('article',10,'hot') : list('work',30,'hot')),
      page === 1 && seed(['banners',channel],()=>pageBanners(channel)),
    ]);
  } else {
    const type = channel === 'category' ? 'post' : channel === 'tag' ? 'all' : 'video';
    await seed(['contents',type,'latest',channel === 'category' ? slug : '',channel === 'tag' ? slug : undefined,page,'',0],
      ()=>list(type,type === 'video' ? 12 : 10));
  }
  return <HydrationBoundary state={dehydrate(client)}>{children}</HydrationBoundary>;
}
