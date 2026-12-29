/**
 * 顶部导航栏配置（settings.nav_config）
 *
 * 与「页面管理」解耦：导航项不再绑定内置页面 key，而是由管理员自定义
 * 「文字 + 图标 + 自定义 URL」，并支持递归嵌套成下拉菜单。
 *
 * 兼容策略：
 * - 老库没有 nav_config（或内容损坏）时，defaultNavConfig() 按页面管理配置生成
 *   与旧版一致的默认导航（并沿用旧 nav_badges 小徽标），升级后无需手动迁移；
 * - 管理员在后台保存导航栏设置后才写入 nav_config，此后前台只认这份配置。
 */
import { NAV_PAGE_KEYS, PAGE_META, defaultPageConfig, homeKeyOf, type PageConfigMap, type PageKey } from './pages';

export interface NavBadgeConfig {
  text: string;
  color: string;
  icon?: string;
}

export interface NavItemConfig {
  id: string;
  label: string;
  /** 图标 key，命中 NAV_ICON_OPTIONS 白名单；空串/缺省表示不显示图标 */
  icon?: string;
  /** 站内 /path、外部 http(s)://、锚点 #；有子项时可留空作纯下拉父级 */
  url: string;
  /** 右上角小徽标（旧「导航标签」能力，随导航项一起保存） */
  badge?: NavBadgeConfig;
  children?: NavItemConfig[];
}

/** 导航项可选图标（必须与前台 src/lib/nav.ts 的 NAV_ICON_MAP 同步） */
export const NAV_ICON_OPTIONS: { value: string; label: string }[] = [
  { value: 'home', label: '首页' },
  { value: 'image', label: '图文' },
  { value: 'file-text', label: '文章' },
  { value: 'video', label: '视频' },
  { value: 'message-square', label: '留言 / 消息' },
  { value: 'pen-line', label: '创作' },
  { value: 'search', label: '搜索' },
  { value: 'bell', label: '通知' },
  { value: 'settings', label: '设置' },
  { value: 'user', label: '用户' },
  { value: 'users', label: '成员' },
  { value: 'link', label: '链接' },
  { value: 'external-link', label: '外链' },
  { value: 'folder', label: '文件夹 / 分组' },
  { value: 'layout-grid', label: '宫格' },
  { value: 'star', label: '星星' },
  { value: 'heart', label: '爱心' },
  { value: 'bookmark', label: '收藏' },
  { value: 'book-open', label: '阅读' },
  { value: 'flame', label: '火焰' },
  { value: 'zap', label: '闪电' },
  { value: 'gift', label: '礼物' },
  { value: 'crown', label: '皇冠' },
  { value: 'sparkles', label: '星芒' },
  { value: 'globe', label: '地球 / 站点' },
  { value: 'tag', label: '标签' },
  { value: 'shield', label: '安全' },
  { value: 'mail', label: '邮件' },
  { value: 'map-pin', label: '地点' },
  { value: 'info', label: '信息' },
  { value: 'music', label: '音乐' },
  { value: 'rss', label: '订阅' },
];

export const NAV_ICON_KEYS = new Set(NAV_ICON_OPTIONS.map((o) => o.value));

/** 导航项右上角小徽标图标白名单（与 src/lib/nav.ts 的 BADGE_ICON_MAP 同步） */
export const NAV_BADGE_ICON_OPTIONS: { value: string; label: string }[] = [
  { value: 'flame', label: '火焰' },
  { value: 'sparkles', label: '星芒' },
  { value: 'star', label: '星星' },
  { value: 'zap', label: '闪电' },
  { value: 'gift', label: '礼物' },
  { value: 'crown', label: '皇冠' },
  { value: 'heart', label: '爱心' },
  { value: 'message', label: '气泡' },
];
export const NAV_BADGE_ICON_KEYS = new Set(NAV_BADGE_ICON_OPTIONS.map((o) => o.value));

export const NAV_BADGE_COLORS = [
  { value: '#1e80ff', label: '掘金蓝' },
  { value: '#ff2442', label: '红' },
  { value: '#f59e0b', label: '橙' },
  { value: '#3b82f6', label: '蓝' },
  { value: '#10b981', label: '绿' },
  { value: '#8b5cf6', label: '紫' },
  { value: '#ec4899', label: '粉' },
];

export const NAV_ITEM_LABEL_MAX = 16;
export const NAV_URL_MAX = 500;
export const NAV_MAX_DEPTH = 3;
export const NAV_MAX_ITEMS = 60;
const NAV_ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

/** 默认导航：旧版页面 key → 默认图标 */
export const DEFAULT_NAV_ICONS: Record<string, string> = {
  home: 'home',
  explore: 'image',
  articles: 'file-text',
  videos: 'video',
  bottle: 'message-square',
  content: 'pen-line',
};

/** 旧版导航项标签文案（与旧 usePages 生成的导航一致） */
function defaultLabel(key: string): string {
  const meta = PAGE_META.find((m) => m.key === key);
  return (meta?.label || key).replace(/（.*）$/, '');
}

/**
 * 自定义 URL 校验：
 * - 空串合法（有子项的父级可留空）；
 * - 站内：以 / 开头，禁止空白、..、协议相对地址 //；
 * - 锚点：# 或 #xxx；
 * - 外链：仅 http(s)://，并校验能被 URL 解析；
 * 非法返回 null，由调用方决定丢弃或提示。
 */
export function normalizeNavUrl(raw: unknown): string | null {
  if (raw === undefined || raw === null) return '';
  if (typeof raw !== 'string') return null;
  let url = raw.trim();
  if (!url) return '';
  if (url.length > NAV_URL_MAX) return null;
  if (/\s/.test(url)) return null;
  if (url.startsWith('#')) return /^#[\w\-]*$/.test(url) ? url : null;
  if (/^https?:\/\//i.test(url)) {
    try {
      const parsed = new URL(url);
      if (!parsed.hostname) return null;
      return url;
    } catch {
      return null;
    }
  }
  if (url.startsWith('/')) {
    if (url.startsWith('//') || url.includes('..')) return null;
    return url;
  }
  return null;
}

export function sanitizeNavBadge(raw: unknown): NavBadgeConfig | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const b = raw as Record<string, unknown>;
  const text = typeof b.text === 'string' ? b.text.trim().slice(0, 4) : '';
  const icon = typeof b.icon === 'string' && NAV_BADGE_ICON_KEYS.has(b.icon) ? b.icon : undefined;
  if (!text && !icon) return null;
  const color = typeof b.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(b.color) ? b.color : '#1e80ff';
  return { text, color, ...(icon ? { icon } : {}) };
}

/** 清洗递归导航项：截断超长文字、过滤非法图标/URL、限制层级与总数；非法项直接丢弃 */
export function normalizeNavItems(raw: unknown, depth = 0, state = { count: 0, ids: new Set<string>() }): NavItemConfig[] {
  if (!Array.isArray(raw) || depth >= NAV_MAX_DEPTH) return [];
  const out: NavItemConfig[] = [];
  for (const item of raw) {
    if (state.count >= NAV_MAX_ITEMS) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const label = typeof obj.label === 'string' ? obj.label.trim().replace(/\s+/g, ' ').slice(0, NAV_ITEM_LABEL_MAX) : '';
    if (!label) continue;

    const children = depth + 1 < NAV_MAX_DEPTH ? normalizeNavItems(obj.children, depth + 1, state) : [];
    const url = normalizeNavUrl(obj.url) ?? '';
    // 叶子节点没有合法 URL 就无法点击，丢弃；父级可以留空 URL 作纯下拉
    if (!url && children.length === 0) continue;

    let id = typeof obj.id === 'string' && NAV_ID_RE.test(obj.id) ? obj.id : '';
    if (!id || state.ids.has(id)) {
      do {
        state.count += 1;
        id = `nav-${state.count}`;
      } while (state.ids.has(id));
    } else {
      state.count += 1;
    }
    state.ids.add(id);

    const icon = typeof obj.icon === 'string' && NAV_ICON_KEYS.has(obj.icon) ? obj.icon : undefined;
    const badge = sanitizeNavBadge(obj.badge) || undefined;
    const next: NavItemConfig = { id, label, url, ...(icon ? { icon } : {}), ...(badge ? { badge } : {}) };
    if (children.length) next.children = children;
    out.push(next);
  }
  return out;
}

/** 解析 settings.nav_config：缺省/损坏返回 null（由调用方回落默认导航）；空数组合法 */
export function parseNavConfig(raw?: string | null): NavItemConfig[] | null {
  if (!raw || !raw.trim()) return null;
  let obj: unknown;
  try {
    obj = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(obj)) return null;
  return normalizeNavItems(obj);
}

/** 入库前清洗：返回规范化 JSON 字符串，任何非法结构都安全归零 */
export function sanitizeNavConfig(value: unknown): string {
  let obj: unknown = value;
  if (typeof value === 'string') {
    try {
      obj = JSON.parse(value);
    } catch {
      return '[]';
    }
  }
  if (!Array.isArray(obj)) return '[]';
  return JSON.stringify(normalizeNavItems(obj));
}

/**
 * 默认导航（未保存 nav_config 时）：
 * 按页面管理的路径/开放状态生成与旧版一致的导航，并沿用旧 nav_badges 小徽标。
 */
export function defaultNavConfig(
  config: PageConfigMap = defaultPageConfig(),
  legacyBadges: Record<string, NavBadgeConfig> = {},
  opts: { hideBottle?: boolean; hideHomeAlias?: boolean } = {},
): NavItemConfig[] {
  const home = homeKeyOf(config);
  const homePath = config[home]?.path || '/';
  const items: NavItemConfig[] = [];
  for (const rawKey of NAV_PAGE_KEYS) {
    const key = rawKey as PageKey;
    const item = config[key];
    if (key !== 'home' && item?.enabled === false) continue;
    if (key === 'bottle' && opts.hideBottle) continue;
    // 首页指向其它页面时，单独的「首页」项会和那个页面重复，旧版就是隐藏掉的
    if (key === 'home' && opts.hideHomeAlias !== false && home !== 'home') continue;
    const url = key === 'home' ? homePath : item?.path || PAGE_META.find((m) => m.key === key)?.path || '/';
    const badge = sanitizeNavBadge(legacyBadges[key]) || undefined;
    items.push({
      id: `page-${key}`,
      label: defaultLabel(key),
      icon: DEFAULT_NAV_ICONS[key] || 'link',
      url,
      ...(badge ? { badge } : {}),
    });
  }
  return items;
}