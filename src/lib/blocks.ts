/**
 * 内容模块化（积木布局）数据模型
 *
 * 后台「内容模块化」按页面把若干小工具（widget）拖进主栏 / 侧栏两个区域，
 * 配置以 JSON 字符串存进 settings.page_blocks，前台通过 /api/common/init 下发。
 * 这里只放纯数据与纯函数，服务端与客户端都可安全引用。
 */

export type BlockRegion = 'main' | 'side';

export type BlockSort = 'hot' | 'latest' | 'liked';

export type BlockType =
  | 'search'
  | 'hot-articles'
  | 'hot-posts'
  | 'videos'
  | 'recent-comments'
  | 'tags'
  | 'toc'
  | 'author'
  | 'related'
  | 'report'
  | 'live'
  | 'active-users'
  | 'random'
  | 'announcement'
  | 'stats'
  | 'links';

/** 模块详细配置项的类型：开关 / 数字 / 短文本 */
export type BlockOptionType = 'switch' | 'number' | 'text';

/** 模块详细配置项元数据：后台弹窗按这份 schema 渲染控件，后端按它做归一化 */
export interface BlockOptionMeta {
  key: string;
  label: string;
  type: BlockOptionType;
  def: boolean | number | string;
  min?: number;
  max?: number;
  hint?: string;
}

export interface BlockItem {
  id: string;
  type: BlockType;
  enabled: boolean;
  /** 自定义标题，留空使用默认标题 */
  title?: string;
  /** 列表条数（仅列表型小工具生效） */
  limit?: number;
  /** 列表排序（仅支持排序的列表型小工具生效） */
  sort?: BlockSort;
  /** 模块详细配置（是否显示头像 / 用户名等），只存与默认值不同的键 */
  config?: Record<string, boolean | number | string>;
}

export interface PageLayout {
  main: BlockItem[];
  side: BlockItem[];
}

export type BlockConfig = Record<string, PageLayout>;

export interface BlockPage {
  key: string;
  label: string;
  desc: string;
  path: string;
}

/** 可配置的页面（key 同时用于前台取配置） */
export const BLOCK_PAGES: BlockPage[] = [
  { key: 'home', label: '首页 / 论坛', desc: '帖子流页面，首页与论坛共用', path: '/' },
  { key: 'articles', label: '文章列表页', desc: '文章频道列表与筛选', path: '/articles' },
  { key: 'article', label: '文章详情页', desc: '文章正文页，含目录、作者、推荐等', path: '/article/[slug]' },
  { key: 'work', label: '图文详情页', desc: '图片页，图片可点开弹窗查看', path: '/work/[id]' },
  { key: 'detail', label: '帖子 / 视频详情页', desc: '帖子与视频正文页', path: '/detail/[id]' },
  { key: 'explore', label: '图文探索页', desc: '瀑布流页面，默认无侧栏', path: '/explore' },
  { key: 'videos', label: '视频列表页', desc: '视频频道列表', path: '/videos' },
  { key: 'category', label: '分类页', desc: '分类下的帖子列表', path: '/category/[slug]' },
  { key: 'tag', label: '标签页', desc: '标签下的全部内容', path: '/tag/[id]' },
];

export interface BlockMeta {
  type: BlockType;
  label: string;
  desc: string;
  /** lucide 图标名，后台映射成组件 */
  icon: string;
  /** 允许放置的区域 */
  regions: BlockRegion[];
  /** 仅在这些页面可用，缺省为全部页面 */
  pages?: string[];
  /** 默认标题 */
  defaultTitle: string;
  /** 是否支持自定义标题 */
  titleable: boolean;
  /** 列表条数范围，null 表示不支持 */
  limit: { min: number; max: number; def: number } | null;
  /** 可选的列表排序，缺省表示不支持 */
  sorts?: { value: BlockSort; label: string }[];
  /** 模块详细配置项（后台「设置」弹窗渲染，前台按 config 生效） */
  options?: BlockOptionMeta[];
}

const CONTENT_SORTS: { value: BlockSort; label: string }[] = [
  { value: 'hot', label: '最热' },
  { value: 'latest', label: '最新' },
  { value: 'liked', label: '最多喜欢' },
];

export const BLOCK_WIDGETS: BlockMeta[] = [
  {
    type: 'search', label: '搜索框', desc: '站内搜索入口，可搜索文章与内容',
    icon: 'Search', regions: ['main', 'side'], defaultTitle: '', titleable: false, limit: null,
    options: [
      { key: 'placeholder', label: '搜索框提示文字', type: 'text', def: '', hint: '留空使用默认提示' },
      { key: 'showButton', label: '显示搜索按钮', type: 'switch', def: true },
    ],
  },
  {
    type: 'hot-articles', label: '文章列表', desc: '文章榜单，可切换排序',
    icon: 'FileText', regions: ['main', 'side'], defaultTitle: '热门文章', titleable: true,
    limit: { min: 3, max: 20, def: 6 }, sorts: CONTENT_SORTS,
    options: [
      { key: 'showRank', label: '显示排名序号', type: 'switch', def: true },
      { key: 'showTime', label: '显示发布时间', type: 'switch', def: true },
    ],
  },
  {
    type: 'hot-posts', label: '论坛列表', desc: '论坛帖子榜单，可切换排序',
    icon: 'MessageSquare', regions: ['main', 'side'], defaultTitle: '热门帖子', titleable: true,
    limit: { min: 3, max: 20, def: 5 }, sorts: CONTENT_SORTS,
    options: [
      { key: 'showRank', label: '显示排名序号', type: 'switch', def: true },
      { key: 'showAuthor', label: '显示作者昵称', type: 'switch', def: true },
      { key: 'showComments', label: '显示评论数', type: 'switch', def: true },
      { key: 'showTime', label: '显示发布时间', type: 'switch', def: true },
    ],
  },
  {
    type: 'videos', label: '视频列表', desc: '视频内容榜单，可切换排序',
    icon: 'Video', regions: ['main', 'side'], defaultTitle: '热门视频', titleable: true,
    limit: { min: 3, max: 20, def: 6 }, sorts: CONTENT_SORTS,
    options: [
      { key: 'showRank', label: '显示排名序号', type: 'switch', def: true },
      { key: 'showViews', label: '显示播放量', type: 'switch', def: true },
    ],
  },
  {
    type: 'recent-comments', label: '最近评论', desc: '全站最新评论与来源内容',
    icon: 'MessagesSquare', regions: ['main', 'side'], defaultTitle: '最近评论', titleable: true,
    limit: { min: 3, max: 12, def: 6 },
    options: [
      { key: 'showAvatar', label: '显示头像', type: 'switch', def: true },
      { key: 'showName', label: '显示用户名', type: 'switch', def: true },
      { key: 'showTime', label: '显示评论时间', type: 'switch', def: true },
      { key: 'showContent', label: '显示评论内容', type: 'switch', def: true },
      { key: 'showSource', label: '显示评论来源', type: 'switch', def: true, hint: '「评论于《内容标题》」一行' },
    ],
  },
  {
    type: 'tags', label: '标签云', desc: '站点热门标签，可点击筛选',
    icon: 'Tags', regions: ['main', 'side'], defaultTitle: '标签', titleable: true, limit: null,
    options: [
      { key: 'count', label: '显示标签数量', type: 'number', def: 0, min: 0, max: 100, hint: '0 表示显示全部' },
      { key: 'showHash', label: '显示 # 前缀', type: 'switch', def: true },
    ],
  },
  {
    type: 'toc', label: '文章目录', desc: '正文标题锚点，过长自动折叠',
    icon: 'ListTree', regions: ['side'], pages: ['article'], defaultTitle: '目录', titleable: true, limit: null,
  },
  {
    type: 'author', label: '作者卡片', desc: '作者信息、数据与最近发布',
    icon: 'UserRound', regions: ['main', 'side'], pages: ['article', 'work', 'detail'], defaultTitle: '', titleable: false, limit: null,
    options: [
      { key: 'showBio', label: '显示作者简介', type: 'switch', def: true },
      { key: 'showStats', label: '显示数据统计', type: 'switch', def: true, hint: '发布 / 粉丝 / 关注三格' },
      { key: 'showRecent', label: '显示最近发布', type: 'switch', def: true },
      { key: 'recentCount', label: '最近发布条数', type: 'number', def: 3, min: 1, max: 6 },
    ],
  },
  {
    type: 'related', label: '相关推荐', desc: '同类型相关内容推荐',
    icon: 'Sparkles', regions: ['main', 'side'], pages: ['article', 'work', 'detail'], defaultTitle: '相关推荐', titleable: true,
    limit: { min: 3, max: 12, def: 6 },
    options: [
      { key: 'showAuthor', label: '显示作者昵称', type: 'switch', def: true },
      { key: 'showViews', label: '显示浏览量', type: 'switch', def: true },
    ],
  },
  {
    type: 'report', label: '举报提示', desc: '引导用户举报违规内容',
    icon: 'Flag', regions: ['main', 'side'], pages: ['article', 'work', 'detail'], defaultTitle: '', titleable: false, limit: null,
    options: [
      { key: 'text', label: '提示文案', type: 'text', def: '', hint: '留空使用默认文案，举报按钮始终保留' },
    ],
  },
  {
    type: 'live', label: '实时动态', desc: '喜欢、关注、评论、发布行为时间线',
    icon: 'Activity', regions: ['main', 'side'], defaultTitle: '实时动态', titleable: true,
    limit: { min: 3, max: 12, def: 6 },
    options: [
      { key: 'showAvatar', label: '显示头像', type: 'switch', def: true },
      { key: 'showTime', label: '显示时间', type: 'switch', def: true },
    ],
  },
  {
    type: 'active-users', label: '活跃用户', desc: '最近活跃的社区用户，按活跃时间排序',
    icon: 'Users', regions: ['main', 'side'], defaultTitle: '活跃用户', titleable: true,
    limit: { min: 3, max: 20, def: 8 },
    options: [
      { key: 'showAvatar', label: '显示头像', type: 'switch', def: true },
      { key: 'showTime', label: '显示最近活跃时间', type: 'switch', def: true },
    ],
  },
  {
    type: 'random', label: '随便看看', desc: '随机抽取热门内容，可换一批',
    icon: 'Shuffle', regions: ['main', 'side'], defaultTitle: '随便看看', titleable: true,
    limit: { min: 3, max: 10, def: 5 },
    options: [
      { key: 'showSummary', label: '显示内容摘要', type: 'switch', def: true },
      { key: 'showMeta', label: '显示评论数与作者', type: 'switch', def: true },
      { key: 'showShuffle', label: '显示「换一批」按钮', type: 'switch', def: true },
    ],
  },
  {
    type: 'announcement', label: '站点公告', desc: '读取系统设置里的站点公告',
    icon: 'Megaphone', regions: ['main', 'side'], defaultTitle: '站点公告', titleable: false, limit: null,
  },
  {
    type: 'stats', label: '站点数据', desc: '用户、帖子、文章、图文数量',
    icon: 'ChartNoAxesColumn', regions: ['main', 'side'], defaultTitle: '站点数据', titleable: true, limit: null,
    options: [
      { key: 'showUsers', label: '显示注册用户数', type: 'switch', def: true },
      { key: 'showPosts', label: '显示论坛帖子数', type: 'switch', def: true },
      { key: 'showArticles', label: '显示文章数', type: 'switch', def: true },
      { key: 'showWorks', label: '显示图文数', type: 'switch', def: true },
    ],
  },
  {
    type: 'links', label: '友情链接', desc: '已审核通过的友情链接',
    icon: 'Link2', regions: ['main', 'side'], defaultTitle: '友情链接', titleable: true,
    limit: { min: 3, max: 20, def: 8 },
    options: [
      { key: 'showLogo', label: '显示站点图标', type: 'switch', def: true },
      { key: 'newTab', label: '新窗口打开链接', type: 'switch', def: true },
    ],
  },
];

const META_MAP = new Map<BlockType, BlockMeta>(BLOCK_WIDGETS.map((m) => [m.type, m]));

export function blockMeta(type: BlockType): BlockMeta {
  return META_MAP.get(type) || BLOCK_WIDGETS[0];
}

export function isBlockType(value: unknown): value is BlockType {
  return typeof value === 'string' && META_MAP.has(value as BlockType);
}

/** 布局版本：后续给已有站点自动补齐新默认侧栏小工具时递增，后台保存时写回 page_blocks._v */
export const BLOCK_CONFIG_VERSION = 2;

const UPGRADE_SIDE_WIDGETS: { page: string; block: BlockItem }[] = [
  { page: 'home', block: { id: 'home-active-users', type: 'active-users', enabled: true, limit: 8 } },
  { page: 'articles', block: { id: 'articles-active-users', type: 'active-users', enabled: true, limit: 8 } },
  { page: 'article', block: { id: 'article-active-users', type: 'active-users', enabled: true, limit: 8 } },
];

/** 默认布局：与改造前的页面结构一致 */
export const DEFAULT_BLOCKS: BlockConfig = {
  home: {
    main: [],
    side: [
      { id: 'home-random', type: 'random', enabled: true, limit: 5 },
      { id: 'home-active-users', type: 'active-users', enabled: true, limit: 8 },
      { id: 'home-hot-posts', type: 'hot-posts', enabled: true, limit: 5 },
      { id: 'home-live', type: 'live', enabled: true, limit: 6 },
      { id: 'home-announcement', type: 'announcement', enabled: true },
    ],
  },
  articles: {
    main: [],
    side: [
      { id: 'articles-search', type: 'search', enabled: true },
      { id: 'articles-active-users', type: 'active-users', enabled: true, limit: 8 },
      { id: 'articles-comments', type: 'recent-comments', enabled: true, limit: 6 },
      { id: 'articles-hot', type: 'hot-articles', enabled: true, limit: 6 },
      { id: 'articles-tags', type: 'tags', enabled: true },
    ],
  },
  article: {
    main: [],
    side: [
      { id: 'article-toc', type: 'toc', enabled: true },
      { id: 'article-author', type: 'author', enabled: true },
      { id: 'article-related', type: 'related', enabled: true, limit: 6 },
      { id: 'article-active-users', type: 'active-users', enabled: true, limit: 8 },
      { id: 'article-report', type: 'report', enabled: true },
    ],
  },
  work: {
    main: [],
    side: [
      { id: 'work-author', type: 'author', enabled: true },
      { id: 'work-related', type: 'related', enabled: true, limit: 6 },
      { id: 'work-report', type: 'report', enabled: true },
    ],
  },
  detail: {
    main: [],
    side: [
      { id: 'detail-author', type: 'author', enabled: true },
      { id: 'detail-related', type: 'related', enabled: true, limit: 6 },
      { id: 'detail-report', type: 'report', enabled: true },
    ],
  },
  explore: { main: [], side: [] },
  videos: {
    main: [],
    side: [
      { id: 'videos-search', type: 'search', enabled: true },
      { id: 'videos-tags', type: 'tags', enabled: true },
    ],
  },
  category: {
    main: [],
    side: [
      { id: 'category-search', type: 'search', enabled: true },
      { id: 'category-tags', type: 'tags', enabled: true },
    ],
  },
  tag: {
    main: [],
    side: [
      { id: 'tag-search', type: 'search', enabled: true },
      { id: 'tag-tags', type: 'tags', enabled: true },
    ],
  },
};

export function defaultLayout(page: string): PageLayout {
  const base = DEFAULT_BLOCKS[page] || { main: [], side: [] };
  return { main: base.main.map((b) => ({ ...b })), side: base.side.map((b) => ({ ...b })) };
}

/** 归一化单个积木：丢弃非法类型、补齐字段、限制条数范围 */
export function normalizeBlock(input: any, seed = 0): BlockItem | null {
  if (!input || !isBlockType(input.type)) return null;
  const meta = blockMeta(input.type);
  const item: BlockItem = {
    id: typeof input.id === 'string' && input.id ? input.id.slice(0, 64) : `${input.type}-${seed}-${Math.random().toString(36).slice(2, 7)}`,
    type: input.type,
    enabled: input.enabled === undefined ? true : Boolean(input.enabled),
  };
  if (meta.titleable && typeof input.title === 'string' && input.title.trim()) item.title = input.title.trim().slice(0, 40);
  if (meta.limit) {
    const n = Number(input.limit);
    item.limit = Number.isFinite(n) ? Math.min(meta.limit.max, Math.max(meta.limit.min, Math.round(n))) : meta.limit.def;
  }
  if (meta.sorts) {
    item.sort = meta.sorts.some((s) => s.value === input.sort) ? input.sort : 'hot';
  }
  if (meta.options?.length) {
    const raw = input.config && typeof input.config === 'object' ? input.config : {};
    const config: Record<string, boolean | number | string> = {};
    for (const opt of meta.options) {
      const v = raw[opt.key];
      let value: boolean | number | string;
      if (opt.type === 'switch') {
        value = v === undefined ? Boolean(opt.def) : Boolean(v);
      } else if (opt.type === 'number') {
        const n = Number(v);
        value = Number.isFinite(n)
          ? Math.min(opt.max ?? n, Math.max(opt.min ?? n, Math.round(n)))
          : Number(opt.def);
      } else {
        value = (typeof v === 'string' ? v : String(opt.def)).trim().slice(0, 100);
      }
      // 只保留与默认值不同的键，JSON 更紧凑，前台读默认值即可
      if (value !== opt.def) config[opt.key] = value;
    }
    if (Object.keys(config).length) item.config = config;
  }
  return item;
}

function normalizeRegion(input: any, region: BlockRegion, page: string, seedBase: number): BlockItem[] {
  if (!Array.isArray(input)) return [];
  const out: BlockItem[] = [];
  const seen = new Set<string>();
  input.slice(0, 24).forEach((raw, i) => {
    const item = normalizeBlock(raw, seedBase + i);
    if (!item) return;
    // 手改 JSON 或历史数据可能把模块放到不允许的页面/区域，这里直接丢弃
    const meta = blockMeta(item.type);
    if (!meta.regions.includes(region)) return;
    if (meta.pages && !meta.pages.includes(page)) return;
    while (seen.has(item.id)) item.id = `${item.id}-${i}`;
    seen.add(item.id);
    out.push(item);
  });
  return out;
}

/**
 * 解析 settings 中的 JSON。
 * 未出现过的页面回落到默认布局；出现过的页面以保存结果为准（允许清空）。
 */
export function parseBlockConfig(raw: unknown): BlockConfig {
  let data: any = raw;
  if (typeof raw === 'string') {
    if (!raw.trim()) return cloneDefaults();
    try { data = JSON.parse(raw); } catch { return cloneDefaults(); }
  }
  if (!data || typeof data !== 'object') return cloneDefaults();
  const config: BlockConfig = {};
  const dataVersion = typeof data === 'object' && !Array.isArray(data) ? Number((data as any)._v || 0) : 0;
  for (const page of BLOCK_PAGES) {
    const layout = data[page.key];
    if (layout && typeof layout === 'object') {
      config[page.key] = {
        main: normalizeRegion(layout.main, 'main', page.key, 100),
        side: normalizeRegion(layout.side, 'side', page.key, 200),
      };
    } else {
      config[page.key] = defaultLayout(page.key);
    }
  }
  // 老数据没有版本号：为文章 / 文章详情 / 论坛（首页）补上「活跃用户」默认小工具；
  // 后台下一次保存会写入 _v，之后管理员删除该模块不会被再次补回。
  if (!Number.isFinite(dataVersion) || dataVersion < BLOCK_CONFIG_VERSION) {
    for (const { page, block } of UPGRADE_SIDE_WIDGETS) {
      const layout = config[page];
      if (layout && layout.side.length < 24 && !layout.side.some((b) => b.type === block.type)) {
        layout.side.push({ ...block });
      }
    }
  }
  return config;
}

export function cloneDefaults(): BlockConfig {
  const out: BlockConfig = {};
  for (const page of BLOCK_PAGES) out[page.key] = defaultLayout(page.key);
  return out;
}

/** 取某个页面可用的模块（按页面限制过滤） */
export function widgetsForPage(page: string): BlockMeta[] {
  return BLOCK_WIDGETS.filter((m) => !m.pages || m.pages.includes(page));
}

export function regionBlocks(layout: PageLayout | undefined, region: BlockRegion): BlockItem[] {
  return (layout?.[region] || []).filter((b) => b.enabled);
}

/** 读取模块详细配置项，未配置时回落默认值（前台小工具统一走这里） */
export function blockOption<T extends boolean | number | string>(block: BlockItem, key: string, def: T): T {
  const v = block.config?.[key];
  return (v === undefined ? def : v) as T;
}
