export type UserRole = 'user' | 'creator' | 'admin' | 'super';

export interface User {
  id: number;
  fur_id: number;
  username: string;
  nickname: string;
  avatar: string | null;
  /** 头像来源：qq / custom / default（本人资料接口下发） */
  avatar_source?: string | null;
  /** QQ 头像地址（本人资料接口下发，用于基本资料头像设置中切换） */
  qq_avatar?: string | null;
  cover: string | null;
  bio: string | null;
  role: UserRole;
  admin_role_id: number | null;
  status?: number;
  gender?: number;
  email?: string | null;
  phone?: string | null;
  created_at?: string;
  /** 注册时 IP 归属地（省级/国家，老用户登录时补采） */
  reg_location?: string | null;
  birthday?: string | null;
  user_tags?: string | null;
  hide_likes?: number;
  hide_following?: number;
  hide_followers?: number;
  hide_status?: number;
  hide_favorites?: number;
  limit_stranger_dm?: number;
  notify_message?: number;
  notify_like?: number;
  notify_comment?: number;
  notify_system?: number;
  notify_dnd?: number;
  stats?: { posts: number; replies: number; likes: number; followers: number; following: number; favorites: number };
  followed?: boolean;
  certified?: boolean;
  realnameVerified?: boolean;
}

export interface Category {
  id: number;
  kind: 'post' | 'work' | 'article';
  name: string;
  slug: string;
  description: string | null;
  icon: string | null;
  sort: number;
  status: number;
  follow_count: number;
  content_count?: number;
  followed?: boolean;
}

export interface Tag {
  id: number;
  name: string;
  slug: string;
  post_count: number;
  follow_count: number;
  view_count: number;
  is_hot: number;
}

export interface Content {
  id: number;
  type: 'post' | 'work' | 'video' | 'article';
  format: string;
  user_id: number;
  category_id: number | null;
  board_id?: number | null;
  title: string | null;
  slug: string;
  summary: string | null;
  content: string | null;
  cover: string | null;
  images: string[];
  video_url: string | null;
  revision: number;
  scheduled_at: string | null;
  review_reason?: string | null;
  status: 'pending' | 'published' | 'rejected' | 'draft' | 'scheduled' | 'offline';
  is_pinned: number;
  is_official: number;
  is_featured: number;
  allow_comment: number;
  visibility: string;
  location: string | null;
  ip_location?: string | null;
  device?: string | null;
  declaration: string | null;
  view_count: number;
  like_count: number;
  comment_count: number;
  favorite_count: number;
  share_count: number;
  extra?: Record<string, unknown> | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  author?: User;
  category?: Category | null;
  tags?: Tag[];
  image_count?: number;
  video_meta?: { width: number | null; height: number | null; size: number | null; duration: number | null } | null;
  cover_meta?: { width: number | null; height: number | null };
  liked?: boolean;
  favorited?: boolean;
  followed_author?: boolean;
}

export interface Comment {
  id: number;
  content_id: number;
  user_id: number;
  parent_id: number | null;
  reply_to_id: number | null;
  content: string;
  like_count: number;
  is_author: number;
  created_at: string;
  ip_location?: string | null;
  user?: User;
  liked?: boolean;
  replies?: Comment[];
  replyCursor?: string;
  reply_to?: string | null;
}

export interface SiteInit {
  bannerLayouts?: Record<string, 'single' | 'triple'>;
  blocks?: import('./blocks').BlockConfig;
  navBadges?: Record<string, { text: string; color: string; icon?: string }>;
  site: {
    name: string;
    browserTitle?: string;
    slogan: string;
    description: string;
    keywords: string;
    url?: string;
    logo: string;
    logoLight: string;
    logoDark: string;
    logoMode: 'combo' | 'image';
    favicon: string;
    noticeAvatar?: string;
    icp: string;
    police: string;
    licenses: { text: string; url: string }[];
    /** 主页默认封面（3 个）：普通用户仅可选这些或纯色 */
    profileCovers: string[];
    status: number;
    closeNotice: string;
    themeColor?: string;
    /** 前台全局圆角（px），来自后台「站点信息 → 前台圆角角度」 */
    cardRadius?: number;
  };
  footer: Record<string, string>;
  home: { heroTitle: string; heroDesc: string; announcement: string };
  features: {
    comment: boolean;
    like: boolean;
    favorite: boolean;
    share: boolean;
    vote: boolean;
    realname: boolean;
    realnameAuto?: boolean;
    captcha: boolean;
    captchaType?: 'image' | 'slider';
    captchaLogin?: boolean;
    captchaRegister?: boolean;
    secretWall?: boolean;
    register?: boolean;
    registerEmailVerify?: boolean;
    registerAudit?: boolean;
    realnameForce?: boolean;
    codeLogin?: boolean;
    oauthQq?: boolean;
    /** 后台「站点信息 → 新窗口打开」：内容详情链接是否在新标签页打开 */
    linkBlank?: boolean;
  };
  upload?: { imageMaxCount: number; imageMaxSize: number; imageTypes: string; videoEnable: boolean; videoMaxSize: number };
  agreement?: { service: string; privacy: string; rules: string; cancel: string };
  /** 后台「系统设置 → 自定义代码」：管理员注入的页头 / 页脚代码 */
  customCode?: { enable: boolean; head: string; footer: string };
  /** 后台「页面管理」：各页面路径 / 是否开放 / 站点首页 */
  pages?: {
    items: Record<string, { path: string; enabled: boolean }>;
    home: string;
    homePath: string;
  };
  /** 后台「页面管理 → 导航栏设置」：自定义导航项（文字 / 图标 / URL，可嵌套 children） */
  nav?: import('./nav-config').NavItemConfig[];
  /**
   * 前台字体：后端已解析成可直接写进 CSS 的完整值。
   * body / heading / mono 是完整 font-family 串，size / lineHeight 为 null 表示不覆盖。
   */
  font?: {
    body: string;
    heading: string;
    mono: string;
    fontSize: number | null;
    scale: number;
    lineHeight: number | null;
    headingSerif: boolean;
  };
  categories: Category[];
  tags: Tag[];
  banners: Banner[];
  user: User | null;
  stats: { users: number; posts: number; works: number; articles: number; videos: number };
}

export interface Banner {
  id: number;
  title: string | null;
  category: string | null;
  author: string | null;
  avatar: string | null;
  date: string | null;
  image: string;
  link: string | null;
  position: string;
  style: string;
  sort: number;
  status: number;
  page?: string;
}

export interface NotificationItem {
  id: number;
  category: string;
  title: string | null;
  content: string | null;
  preview: string | null;
  link: string | null;
  is_read: number;
  created_at: string;
  actor?: User | null;
  target_type?: string | null;
  target_id?: number | null;
}