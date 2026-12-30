import { cache } from 'react';
import type { Metadata } from 'next';
import { publicSiteInit } from './site-init';
import { one } from './db';
import { plain } from './sanitize';
import { contentFromRow, contentSelect, hydrateTags, visibilityWhere } from './content';
import { contentHref } from './content-path';
import type { Content } from './types';

export const siteData = cache(publicSiteInit);
export const origin = cache(async () => {
  for (const candidate of [(await siteData()).site.url, process.env.SITE_URL, process.env.NEXT_PUBLIC_SITE_URL]) {
    if (!candidate) continue;
    try {
      const url = new URL(candidate);
      if (/^https?:$/.test(url.protocol) && !url.username && !url.password) return url.origin;
    } catch { /* fall through to the configured deployment address */ }
  }
  return '';
});

export function detailKey(type: string) {
  return type === 'article' || type === 'work' ? type : 'detail';
}

function asset(src: string | null | undefined, base: string) {
  if (!src) return;
  try {
    const u = new URL(src, base);
    if (/^https?:$/.test(u.protocol) && !u.username && !u.password) return u.href;
  } catch { /* ignore malformed media URLs */ }
}

const channels = {
  home: ['社区首页','浏览社区帖子、创作与讨论'],
  articles: ['文章频道','阅读社区作者发布的文章与创作经验'],
  explore: ['图文频道','浏览社区图文与原创作品'],
  videos: ['视频频道','浏览创作者发布的社区视频'],
  faq: ['常见问题','投稿、评论、私信与账号使用说明'],
  links: ['友情链接','社区合作站点'],
  search: ['搜索','搜索社区公开内容'],
  forum: ['社区论坛','社区帖子和板块讨论'],
};
type Route = keyof typeof channels | 'category' | 'tag' | 'furid' | Content['type'];
type Taxon = {name:string; slug:string; description?:string};
type PageData = { metadata: Metadata; schema?: object; content?: Content; taxon?: Taxon };
const hidden: PageData = {metadata:{robots:{index:false,follow:false}}};
export type Params = { params: Promise<Record<string,string>>; searchParams: Promise<Record<string,string|string[]|undefined>> };

export async function describe(route: Route, props: Params) {
  const [params, search] = await Promise.all([props.params, props.searchParams]);
  if (search?.preview === '1') return hidden;
  const term = typeof search?.q === 'string' ? search.q.trim().slice(0,80) : '';
  const n = Number(search?.page);
  const page = ['articles','videos','explore','tag','category'].includes(route) &&
    Number.isSafeInteger(n) && n >= 2 && n <= 100 ? n : 1;
  return readPage(route, params?.slug || params?.id || params?.furId || (route === 'search' ? term : ''), page);
}

// React request scope only. A public page never authorizes a later API request.
const readPage = cache(async (route: Route, key: string, page: number): Promise<PageData> => {
  const [{site,pages}, base] = await Promise.all([siteData(), origin()]);
  if (!site.status || key.length > 200) return hidden;
  const label = site.browserTitle || site.name;
  let path = pages.items[route]?.path || '/' + route;
  let name = '', description = '', kind = 'CollectionPage';
  let content: Content | undefined, taxon: Taxon | undefined;
  let image: string | undefined;
  let subject: object | undefined;
  const keywords = [site.keywords];
  if (route === 'category' || route === 'tag') {
    if (route === 'tag' && !/^\d+$/.test(key)) return hidden;
    const row = await one<Taxon>(route === 'tag' ? 'SELECT name,slug FROM tags WHERE id=?' :
      'SELECT name,slug,description FROM categories WHERE slug=? AND status=1', [key]);
    if (!row?.slug) return hidden;
    taxon = row;
    path = '/' + route + '/' + encodeURIComponent(route === 'tag' ? String(Number(key)) : row.slug);
    name = row.name + (route === 'tag' ? ' · 标签' : ' · 分类');
    description = row.description || '浏览与' + row.name + '相关的社区内容';
    keywords.push(row.name);
  } else if (route === 'furid') {
    if (!/^\d+$/.test(key)) return hidden;
    const user = await one<{nickname:string;bio:string;avatar:string}>(
      'SELECT nickname,bio,avatar FROM users WHERE fur_id=? AND status=1 AND COALESCE(hide_status,0)=0',[key]);
    if (!user) return hidden;
    name = user.nickname + '的主页';
    path = '/furid/' + Number(key);
    description = user.bio || user.nickname + '的公开创作';
    kind = 'ProfilePage';
    image = asset(user.avatar,base);
    subject = {'@type':'Person', name:user.nickname, image};
  } else if (route === 'post' || route === 'video' || route === 'article' || route === 'work') {
    if (pages.items[detailKey(route)]?.enabled === false || !key) return hidden;
    const column = /^\d+$/.test(key) ? 'c.id' : 'c.slug';
    const row = await one<any>(contentSelect + ` WHERE ${column}=? AND c.type=? AND c.status='published'
      AND c.deleted_at IS NULL AND ${visibilityWhere(null).sql} LIMIT 1`, [key,route]);
    if (!row) return hidden;
    content = contentFromRow(row);
    await hydrateTags([content]);
    const text = plain(content.content || '').replace(/\s+/g,' ').trim();
    name = plain(content.extra?.seo_title || content.title || content.summary || text.slice(0,60)) || '社区作品 ' + content.id;
    description = plain(content.extra?.seo_description || content.summary || text || name);
    path = contentHref(content);
    keywords.push(content.category?.name || '', ...(content.tags || []).map(t=>t.name));
    image = asset(content.cover || content.images[0],base);
    kind = route === 'post' ? 'DiscussionForumPosting' : 'Article';
  } else {
    if (pages.items[route]?.enabled === false) return hidden;
    [name,description] = channels[route];
    if (route === 'home') {
      path = '/';
      name = label;
      description = site.description || site.slogan || description;
      kind = 'WebSite';
    }
    if (route === 'forum' || pages.home === route) path = '/';
    if (route === 'search') {
      kind = 'SearchResultsPage';
      if (key) name = '搜索 · ' + plain(key);
    }
  }
  if (page > 1) {
    path += '?page=' + page;
    name += ' · 第 ' + page + ' 页';
  }
  const url = base ? base + path : undefined;
  const title = name === label ? name : name + ' - ' + label;
  description = plain(description).slice(0,200);
  image ||= asset(site.logo,base) || asset('/brand/logo.png',base);
  const tags = [...new Set(keywords.flatMap(k=>k.split(/[,，]/)).map(k=>k.trim()).filter(Boolean))];
  const publishedTime = content ? new Date(content.published_at || content.created_at).toISOString() : undefined;
  const modifiedTime = content ? new Date(content.updated_at).toISOString() : undefined;
  const author = content?.author;
  const metadata: Metadata = {
    title:{absolute:title}, description, keywords: tags.length ? tags : [name],
    alternates:{canonical:url}, robots:{index:!!url && route !== 'search' && route !== 'forum', follow:true},
    openGraph:{title:name,description,siteName:site.name,url,images:image ? [image] : [],
      ...(content ? {type:'article' as const, publishedTime,modifiedTime,section:content.category?.name,tags,
        authors:author?.nickname ? [author.nickname] : []} : {type:'website' as const})},
  };
  const main = {'@type':kind,name,url,description,image,mainEntity:subject,keywords:tags,
    ...(content && {headline:content.title || name,datePublished:publishedTime,dateModified:modifiedTime,
      author:{'@type':'Person',name:author?.nickname,url:author?.fur_id ? base + '/furid/' + author.fur_id : undefined},
      articleSection:content.category?.name,mainEntityOfPage:url})};
  const graph:object[] = [main];
  if (path !== '/') graph.push({'@type':'BreadcrumbList',itemListElement:[
    {'@type':'ListItem',position:1,name:site.name,item:base+'/'},
    {'@type':'ListItem',position:2,name,item:url},
  ]});
  return {metadata,content,taxon,schema:url ? {'@context':'https://schema.org','@graph':graph} : undefined};
});

export function pageMetadata(route: Route) {
  return async (props: Params) => (await describe(route,props)).metadata;
}
