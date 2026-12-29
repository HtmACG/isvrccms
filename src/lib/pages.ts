/**
 * 页面管理数据模型
 *
 * 前台页面是 Next App Router 的静态路由，这里不改物理路由文件，只做「运行时覆盖」：
 * 每个页面配一条 path（访客实际访问的地址）、enabled（是否开放）、home（是否站点首页）。
 * 配置以 JSON 字符串存进 settings.page_config，随 /api/common/init 下发，
 * 前台导航 / 首页解析 / 禁用拦截全走同一份配置，所以是单一来源。
 *
 * 为什么不做成动态路由：`/[slug]` 一落地，全站（含 /article/[slug]、/detail/[id]）
 * 都要过一遍动态解析，静态渲染的优势全没了。运行时覆盖只多一次客户端比对。
 *
 * 约定：
 * - key 是「页面身份」，永远稳定，不随 path 变化；
 * - path 是「寻址」，可改但必须唯一；
 * - 详情页（article/work/detail/category/tag）是动态路由，path 只做展示与导航拼接，不可改；
 * - 首页 / 登录 / 注册是系统入口，不可禁用，也不能被改成别的页面。
 */

/** 页面 key：与前台路由一一对应 */
export type PageKey =
  | 'home'
  | 'explore'
  | 'articles'
  | 'videos'
  | 'bottle'
  | 'content'
  | 'chat'
  | 'mine'
  | 'search'
  | 'notifications'
  | 'settings'
  | 'article'
  | 'work'
  | 'detail';

export interface PageConfig {
  key: PageKey;
  /** 页面身份之外的可编辑部分 */
  path: string;
  enabled: boolean;
}

/** 后台 / 前台共用的页面元数据 */
export interface PageMeta {
  key: PageKey;
  label: string;
  /** 未改动时的默认路径 */
  path: string;
  /** 动态路由（详情页）：路径来自数据，不可改 */
  dynamic?: boolean;
  /** 是否允许改路径 */
  editable: boolean;
  /** 是否允许禁用（首页等系统入口不可禁） */
  disableable: boolean;
  /** 是否可设为站点首页 */
  homeable: boolean;
  /** 改动路径时提示这个页面承载的功能，避免管理员把入口改到没人找得到的地方 */
  note: string;
}

export const PAGE_META: PageMeta[] = [
  { key: 'home', label: '首页（社区聚合流）', path: '/', editable: false, disableable: false, homeable: true, note: '站点根路径，首页内容会按「站点首页」设置切换，路径固定为 /' },
  { key: 'explore', label: '图文瀑布流', path: '/explore', editable: true, disableable: true, homeable: true, note: '图片内容浏览入口，也是最常被设为首页的页面' },
  { key: 'articles', label: '文章频道', path: '/articles', editable: true, disableable: true, homeable: true, note: '长文列表与筛选' },
  { key: 'videos', label: '视频频道', path: '/videos', editable: true, disableable: true, homeable: true, note: '视频列表' },
  { key: 'bottle', label: '留言墙', path: '/bottle', editable: true, disableable: true, homeable: true, note: '匿名留言墙，受「页面设置 → 匿名墙」开关控制' },
  { key: 'content', label: '创作者中心', path: '/content', editable: true, disableable: true, homeable: false, note: '投稿入口的落地页，禁用它会让「投稿 → 内容中心」失效' },
  { key: 'chat', label: '消息（私信 / 通知）', path: '/chat', editable: true, disableable: true, homeable: false, note: '消息中心与私信合并后的统一入口：头部「消息」、移动端底栏「消息」与抽屉都指向这里' },
  { key: 'mine', label: '我的', path: '/mine', editable: true, disableable: true, homeable: false, note: '移动端底部导航「我的」' },
  { key: 'search', label: '搜索结果', path: '/search', editable: true, disableable: true, homeable: false, note: '头部搜索框的落地页，禁用后搜索不可用' },
  { key: 'notifications', label: '通知中心（已并入消息页）', path: '/notifications', editable: true, disableable: true, homeable: false, note: '兼容旧链接：访问自动跳转到消息页的「通知」标签' },
  { key: 'settings', label: '账号设置', path: '/settings', editable: true, disableable: true, homeable: false, note: '含协议、实名、举报等子页，禁用会连带这些子页不可进入' },
  { key: 'article', label: '文章详情', path: '/article', editable: false, dynamic: true, disableable: true, homeable: false, note: '动态路由 /article/[slug]，前缀固定' },
  { key: 'work', label: '图文详情', path: '/work', editable: false, dynamic: true, disableable: true, homeable: false, note: '动态路由 /work/[slug]，前缀固定' },
  { key: 'detail', label: '帖子 / 视频详情', path: '/detail', editable: false, dynamic: true, disableable: true, homeable: false, note: '动态路由 /detail/[id]，前缀固定' },
];

export const PAGE_KEYS = PAGE_META.map((p) => p.key);

/** 顶部导航能落到哪些页面：这决定改路径后导航是否跟着变 */
export const NAV_PAGE_KEYS: PageKey[] = ['home', 'explore', 'articles', 'videos', 'bottle', 'content'];

export type PageConfigMap = Record<string, PageConfig>;

/**
 * 路径校验：必须以 / 开头、不带协议与查询串、不允许 .. 与连续斜杠。
 * 不合法就整条配置回落默认值 —— 宁可用默认路径，也不能让管理员手滑把站点导航改到 404。
 */
export function normalizePath(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  let p = raw.trim();
  if (!p) return fallback;
  // 允许管理员直接粘贴完整 URL，把 origin 剥掉
  if (/^https?:\/\//i.test(p)) {
    try { p = new URL(p).pathname; } catch { return fallback; }
  }
  if (!p.startsWith('/')) p = `/${p}`;
  p = p.replace(/\/{2,}/g, '/').replace(/\/+$/, '') || '/';
  if (p === '/') return '/';
  if (/[\s?#]/.test(p) || p.includes('..')) return fallback;
  // 只允许小写字母、数字、- _ /，避免中文 / 编码混乱导致前后端不一致
  if (!/^\/[a-z0-9\-_/]+$/.test(p)) return fallback;
  // 系统保留路径不能抢
  if (RESERVED_PATHS.has(p)) return fallback;
  return p;
}

/** 保留路径：后台、接口、上传、静态资源、鉴权相关 */
export const RESERVED_PATHS = new Set([
  '/admin', '/api', '/uploads', '/brand', '/_next', '/static', '/favicon.ico', '/robots.txt', '/sitemap.xml',
  '/login', '/register', '/forgot-password', '/403', '/404', '/500',
]);

/** 默认配置（未保存过任何配置时与后台「恢复默认」都用这份） */
export function defaultPageConfig(): PageConfigMap {
  return Object.fromEntries(
    PAGE_META.map((m) => [m.key, { key: m.key, path: m.path, enabled: true }]),
  ) as PageConfigMap;
}

/**
 * 解析 settings.page_config。
 * 老库没有这条键 → 全部默认；JSON 坏了 → 全部默认；
 * 单项坏了（路径冲突 / 保留路径 / 非法字符）→ 该项回落默认，其余照用。
 */
export function parsePageConfig(raw?: string | null, homeKey?: string | null): PageConfigMap {
  const base = defaultPageConfig();
  let obj: any = null;
  if (raw) {
    try { obj = JSON.parse(raw); } catch { obj = null; }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return applyHome(base, homeKey);

  const out: PageConfigMap = {};
  const used = new Set<string>();
  // 结构顺序决定抢路径的优先级：首页固定 /、详情页固定前缀，先占住；
  // 可改路径的页面随后分配，撞了谁后到谁退回默认。这样一次手滑只会丢一项配置，不会连带全站。
  const ordered = PAGE_META.filter((m) => !m.editable).concat(PAGE_META.filter((m) => m.editable));
  for (const meta of ordered) {
    const item = obj[meta.key];
    let path = meta.editable ? normalizePath(item?.path, meta.path) : meta.path;
    if (used.has(path)) path = meta.path;
    // 默认路径也可能已被别的页面改过去占用，此时只能退到带后缀的兜底
    if (used.has(path)) path = `${meta.path === '/' ? '' : meta.path}-${meta.key}`;
    used.add(path);
    const enabled = meta.disableable ? item?.enabled !== false : true;
    out[meta.key] = { key: meta.key, path, enabled };
  }
  return applyHome(out, homeKey);
}

function applyHome(config: PageConfigMap, homeKey?: string | null): PageConfigMap {
  const valid = typeof homeKey === 'string' && PAGE_META.some((m) => m.key === homeKey && m.homeable);
  const wanted = valid ? (homeKey as PageKey) : 'home';
  // 首页必须是启用的可 home 页；被禁用了就退回默认首页
  if (!config[wanted]?.enabled) return withHome(config, 'home');
  return withHome(config, wanted);
}

/** 首页标记挂到一个固定键上，方便前端一眼取到 */
export function withHome(config: PageConfigMap, key: PageKey): PageConfigMap {
  const out: PageConfigMap = {};
  for (const [k, v] of Object.entries(config)) out[k] = { ...v, isHome: k === key } as PageConfig & { isHome?: boolean };
  return out;
}

/** 从解析后的配置里取首页 key */
export function homeKeyOf(config: PageConfigMap): PageKey {
  for (const [k, v] of Object.entries(config)) if ((v as any).isHome) return k as PageKey;
  return 'home';
}

export interface PublicPageConfig {
  /** 各页面最终路径 / 启用状态 */
  items: Record<string, { path: string; enabled: boolean }>;
  /** 站点首页对应的页面 key */
  home: PageKey;
  /** 首页路径，导航 Logo 与「首页」项都用它 */
  homePath: string;
}

/**
 * 下发给前台的瘦身版：只保留 path / enabled，不带 note 之类的后台文案。
 * init 是首屏接口，能省一个字节是一个。
 */
export function publicPageConfig(config: PageConfigMap): PublicPageConfig {
  const home = homeKeyOf(config);
  return {
    items: Object.fromEntries(Object.entries(config).map(([k, v]) => [k, { path: v.path, enabled: v.enabled }])),
    home,
    homePath: config[home]?.path || '/',
  };
}

/**
 * 前台解析某个路径归属哪个页面。最长前缀优先，所以 /articles 不会被 /article 抢走。
 * 用于：导航高亮、禁用拦截、把「/」识别成当前首页内容。
 */
export function matchPageKey(config: PageConfigMap, pathname: string): PageKey | null {
  const clean = (pathname || '/').replace(/\/+$/, '') || '/';
  let best: { key: PageKey; len: number; order: number } | null = null;
  PAGE_META.forEach((meta, order) => {
    const item = config[meta.key];
    if (!item || item.path === '/') return;
    const p = item.path;
    if (clean === p || clean.startsWith(`${p}/`)) {
      // 同长度时以 PAGE_META 顺序为准（先声明的更具体，如 articles 在 article 之前）
      if (!best || p.length > best.len || (p.length === best.len && order < best.order)) {
        best = { key: meta.key, len: p.length, order };
      }
    }
  });
  if (best) return (best as { key: PageKey }).key;
  return clean === '/' ? homeKeyOf(config) : null;
}

/** 把某个页面 key 解析成实际可访问路径（replace 用于详情页拼参数） */
export function pageHref(config: PageConfigMap, key: PageKey, sub?: string): string {
  const p = config[key]?.path || PAGE_META.find((m) => m.key === key)?.path || '/';
  if (!sub) return p;
  return `${p === '/' ? '' : p}/${sub}`.replace(/\/{2,}/g, '/');
}
