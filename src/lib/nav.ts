/* 顶部导航辅助数据：内置默认项、徽标图标映射与自定义导航图标映射 */
import {
  Bell, BookOpen, Bookmark, Crown, ExternalLink, FileText, Flame, Folder, Gift, Globe, Heart, Home, Image as ImageIcon,
  Info, LayoutGrid, Link2, Mail, MapPin, MessageCircleMore, MessageSquareText, Music, PenLine, Rss, Search, Settings,
  Shield, Sparkles, Star, Tag, UserRound, Users, Video, Zap, type LucideIcon,
} from 'lucide-react';
import { ArticleCreateIcon, ImagesCreateIcon, MomentCreateIcon, VideoCreateIcon } from '@/components/site/create-icons';

export const NAV_ITEMS = [
  { href: '/', label: '首页' },
  { href: '/explore', label: '图文' },
  { href: '/videos', label: '视频' },
  { href: '/articles', label: '文章' },
  { href: '/bottle', label: '留言墙' },
  { href: '/content', label: '创作者中心' },
];

/**
 * 导航项 href → 页面 key。
 * 后台「页面管理」允许改路径，改了之后导航项的地址会变，但小标签理应跟着页面走，
 * 所以标签配置按 key 存；这张表只用来把旧的 href 存法折算成 key。
 */
export const PAGE_KEY_BY_HREF: Record<string, string> = {
  '/': 'home',
  '/explore': 'explore',
  '/videos': 'videos',
  '/articles': 'articles',
  '/bottle': 'bottle',
  '/content': 'content',
};

/** 投稿入口单一来源：头部投稿菜单与移动端发布面板共用（图标为手工双色 SVG，见 create-icons）。
 *  gate=true 表示需创作者认证（未认证点击跳认证申请页）；论坛发帖（post）免认证但仅纯文本。
 *  color 用于图标同色投影（取消灰底）。 */
export const CREATE_ITEMS = [
  { href: '/work-publish', label: '图文', desc: '插画与摄影图集', icon: ImagesCreateIcon, gate: true, color: '#7b61ff' },
  { href: '/publish/post', label: '动态', desc: '分享此刻想法', icon: MomentCreateIcon, gate: false, color: '#00b96b' },
  { href: '/publish/video', label: '视频', desc: '上传视频作品', icon: VideoCreateIcon, gate: true, color: '#ff7d00' },
  { href: '/article-publish', label: '文章', desc: '长文与教程', icon: ArticleCreateIcon, gate: true, color: '#1e80ff' },
];

export const BADGE_COLORS = [
  { value: '#1e80ff', label: '掘金蓝' },
  { value: '#ff2442', label: '红' },
  { value: '#f59e0b', label: '橙' },
  { value: '#3b82f6', label: '蓝' },
  { value: '#10b981', label: '绿' },
  { value: '#8b5cf6', label: '紫' },
  { value: '#ec4899', label: '粉' },
];

export type NavBadge = { text: string; color: string; icon?: string };

/** 导航小标可选线性图标（与后台「页面管理 → 导航标签」共用） */
export const BADGE_ICONS: { value: string; label: string }[] = [
  { value: 'flame', label: '火焰' },
  { value: 'sparkles', label: '星芒' },
  { value: 'star', label: '星星' },
  { value: 'zap', label: '闪电' },
  { value: 'gift', label: '礼物' },
  { value: 'crown', label: '皇冠' },
  { value: 'heart', label: '爱心' },
  { value: 'message', label: '气泡' },
];

export const BADGE_ICON_MAP: Record<string, LucideIcon> = {
  flame: Flame,
  sparkles: Sparkles,
  star: Star,
  zap: Zap,
  gift: Gift,
  crown: Crown,
  heart: Heart,
  message: MessageCircleMore,
};

/**
 * 自定义导航项图标映射：key 必须与 src/lib/nav-config.ts 的 NAV_ICON_OPTIONS 同步。
 * 管理后台保存的是字符串 key，前台渲染时查这张表，避免把任意 SVG/class 注入页面。
 */
export const NAV_ICON_MAP: Record<string, LucideIcon> = {
  home: Home,
  image: ImageIcon,
  'file-text': FileText,
  video: Video,
  'message-square': MessageSquareText,
  'pen-line': PenLine,
  search: Search,
  bell: Bell,
  settings: Settings,
  user: UserRound,
  users: Users,
  link: Link2,
  'external-link': ExternalLink,
  folder: Folder,
  'layout-grid': LayoutGrid,
  star: Star,
  heart: Heart,
  bookmark: Bookmark,
  'book-open': BookOpen,
  flame: Flame,
  zap: Zap,
  gift: Gift,
  crown: Crown,
  sparkles: Sparkles,
  globe: Globe,
  tag: Tag,
  shield: Shield,
  mail: Mail,
  'map-pin': MapPin,
  info: Info,
  music: Music,
  rss: Rss,
};

/** 解析 settings.nav_badges（JSON：{ "/explore": { text, color, icon } }），非法输入安全回落 */
export function parseNavBadges(raw?: string): Record<string, NavBadge> {
  if (!raw) return {};
  try {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
    const out: Record<string, NavBadge> = {};
    for (const item of NAV_ITEMS) {
      const b = (obj as Record<string, any>)[item.href];
      const text = typeof b?.text === 'string' ? b.text.trim().slice(0, 4) : '';
      const icon = typeof b?.icon === 'string' && BADGE_ICON_MAP[b.icon] ? b.icon : undefined;
      if (b && (text || icon)) {
        out[item.href] = {
          text,
          color: typeof b.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(b.color) ? b.color : '#1e80ff',
          ...(icon ? { icon } : {}),
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

/** 合法页面 key 集合：只认导航里出现的 6 个页面，避免脏数据把随机键塞进 frontend */
const NAV_KEYS = new Set(NAV_ITEMS.map((n) => PAGE_KEY_BY_HREF[n.href] ?? n.href));

/** 单个标签值的净化：文本截 4 字、颜色必须 6 位十六进制、图标必须在白名单 */
function normalizeBadge(b: any): NavBadge | null {
  if (!b || typeof b !== 'object') return null;
  const text = typeof b.text === 'string' ? b.text.trim().slice(0, 4) : '';
  const icon = typeof b.icon === 'string' && BADGE_ICON_MAP[b.icon] ? b.icon : undefined;
  if (!text && !icon) return null;
  return {
    text,
    color: typeof b.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(b.color) ? b.color : '#1e80ff',
    ...(icon ? { icon } : {}),
  };
}

/**
 * 解析导航小标签，返回以「页面 key」为索引的表。
 *
 * 兼容两种存法：
 * - 新：{ "explore": {...} } —— 按页面身份存，页面管理改了路径标签仍然在；
 * - 旧：{ "/explore": {...} } —— 早期按 href 存，读的时候自动折算成 key，不用做数据迁移。
 *
 * 注意不要再复用 parseNavBadges()：那个函数只按 NAV_ITEMS 的固定 href 取值，
 * 新格式的 key 一条都读不到（曾导致保存后 init 里 navBadges 恒为空）。
 */
export function parseNavBadgesByKey(raw?: string | null): Record<string, NavBadge> {
  if (!raw) return {};
  let obj: any;
  try {
    obj = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const out: Record<string, NavBadge> = {};
  for (const [rawKey, value] of Object.entries(obj)) {
    const key = PAGE_KEY_BY_HREF[rawKey] ?? rawKey;
    if (!NAV_KEYS.has(key)) continue;
    const badge = normalizeBadge(value);
    if (badge) out[key] = badge;
  }
  return out;
}