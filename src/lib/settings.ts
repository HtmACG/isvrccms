import { query } from './db';

import { parseBlockConfig, type BlockConfig } from './blocks';
import { parseNavBadgesByKey, type NavBadge } from './nav';
import { defaultNavConfig, parseNavConfig, type NavItemConfig } from './nav-config';
import { PAGE_META, publicPageConfig, parsePageConfig, type PublicPageConfig } from './pages';
import { resolveFont } from './font';
import { DEFAULT_PROFILE_COVERS } from './profile-covers';

export type RawSettings = Record<string, string>;

export const bannerPages = ['home', 'explore', 'articles'];
export function bannerLayouts(s: RawSettings) {
  return Object.fromEntries(bannerPages.map(page => [page, s['banner_layout_' + page] === 'single' ? 'single' : 'triple']));
}

async function loadSettings(): Promise<RawSettings> {
  const rows = await query<{ skey: string; svalue: string }>('SELECT skey, svalue FROM settings');
  return Object.fromEntries(rows.map((row) => [row.skey, row.svalue ?? '']));
}

export async function getSettings(stored = false): Promise<RawSettings> {
  const settings = await loadSettings();
  // 路径依赖构建产物，管理端编辑保存值，前台仅使用当前构建的映射。
  if (!stored && process.env.CMS_ACTIVE_PATHS) {
    const active = JSON.parse(process.env.CMS_ACTIVE_PATHS);
    const pages = parsePageConfig(settings.page_config);
    for (const page of PAGE_META) {
      if (page.editable) pages[page.key].path = active[page.path] || page.path;
    }
    settings.page_config = JSON.stringify(pages);
  }
  return settings;
}

export const truthy = (value: unknown, fallback = false) =>
  value === undefined || value === null || value === '' ? fallback : ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());

export const numeric = (value: unknown, fallback = 0) => {
  // 空串要按「没填」处理：Number('') === 0 且 isFinite(0) 为真，
  // 不先挡掉会让所有 numeric(x, 默认值) 的默认值形同虚设 ——
  // 例如 session_timeout 空串会算出 0 分钟会话，后台数字框空着保存一次就把 0 写进库。
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

export const text = (value: unknown, fallback = '') => (value === undefined || value === null ? fallback : String(value));

/** 页脚许可证 / 备案清单条目：文本 + 可选外链 */
export interface LicenseItem { text: string; url: string }

/** 敏感配置键：GET 管理端设置时掩码返回，PATCH 时跳过「掩码原样回传」的值，避免令牌明文泄露 / 误覆盖 */
export const SECRET_SETTING_KEYS = ['api_token', 'imagebed_token', 'mail_smtp_pass', 'oauth_qq_appkey', 'realname_aliyun_appcode'] as const;
export const SECRET_MASK = '••••••••';
export function maskSecrets<T extends Record<string, unknown>>(s: T): T {
  const out = { ...s };
  for (const k of SECRET_SETTING_KEYS) {
    const v = String((out as Record<string, unknown>)[k] || '');
    if (v) (out as Record<string, unknown>)[k] = SECRET_MASK;
  }
  return out;
}
export const isMaskedSecret = (v: unknown) => typeof v === 'string' && v.includes(SECRET_MASK);

/** 解析许可证清单：每行一项，格式「文本|链接」（链接可省略）；留空返回空列表，页脚不展示扩展备案号 */
export function parseLicenses(raw: unknown): LicenseItem[] {
  const s = text(raw);
  if (!s.trim()) return [];
  const items = s.split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const i = line.indexOf('|');
      const t = (i < 0 ? line : line.slice(0, i)).trim();
      const u = (i < 0 ? '' : line.slice(i + 1)).trim();
      return { text: t, url: /^https?:\/\//i.test(u) ? u : '' };
    })
    .filter((x) => x.text);
  return items;
}

/** 解析主页默认封面：每行一个图片 URL，最多 3 个；留空回落内置默认封面 */
export function parseProfileCovers(raw: unknown): string[] {
  const s = text(raw);
  if (!s.trim()) return DEFAULT_PROFILE_COVERS;
  const items = s.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 3);
  return items.length ? items : DEFAULT_PROFILE_COVERS;
}

export function siteInfo(s: RawSettings) {
  return {
    name: text(s.site_name, 'InkCharmSeerPro'),
    // 浏览器标签标题：后台可单独设置；留空回退站点名称（站点名称再缺省时回退品牌名）
    browserTitle: text(s.site_browser_title).trim().slice(0, 120) || text(s.site_name, 'IsvrcCMS').trim() || 'IsvrcCMS',
    slogan: text(s.site_slogan),
    description: text(s.site_description),
    keywords: text(s.site_keywords),
    url: text(s.site_url),
    logo: text(s.site_logo),
    logoLight: text(s.site_logo_light),
    logoDark: text(s.site_logo_dark),
    logoMode: text(s.site_logo_mode, 'combo') === 'image' ? 'image' : 'combo',
    favicon: text(s.site_favicon),
    noticeAvatar: text(s.system_notice_avatar),
    icp: text(s.site_icp),
    police: text(s.site_police),
    licenses: parseLicenses(s.site_licenses),
    profileCovers: parseProfileCovers(s.profile_default_covers),
    status: Number(s.site_status ?? 1),
    closeNotice: text(s.site_close_notice),
    themeColor: /^#[0-9a-fA-F]{6}$/.test(text(s.theme_color)) ? s.theme_color : '#1e80ff',
    // 前台全局圆角：0~32px，缺省 12px；由 SiteProvider 写入 --card-radius，卡片/控件/浮层统一读取
    cardRadius: Math.min(32, Math.max(0, Math.round(numeric(s.card_radius, 12)))),
  };
}

/**
 * 前台字体：把后台存的几个 key 解析成可直接写进 CSS 的完整值。
 *
 * 全部走系统字体栈，不下载字体文件 —— 中文字体动辄 10MB+，
 * 走外链在国内基本不可用，自托管又会拖慢首屏。详见 src/lib/font.ts。
 */
export function fontInfo(s: RawSettings) {
  return resolveFont({
    cjk: text(s.font_cjk, 'system'),
    latin: text(s.font_latin, 'inter'),
    code: text(s.font_code, 'system'),
    cjkCustom: text(s.font_cjk_custom),
    size: s.font_size,
    scale: s.font_scale,
    lineHeight: s.font_line_height,
    headingSerif: s.font_heading_serif,
  });
}

/** 上传限制：前台发布器与上传接口共用同一口径 */
export function uploadInfo(s: RawSettings) {  return {
    imageMaxCount: Math.min(18, Math.max(1, numeric(s.upload_image_max_count, 9))),
    imageMaxSize: numeric(s.upload_image_max_size, 10),
    imageTypes: text(s.upload_image_types, 'jpg,png,gif,webp'),
    videoEnable: truthy(s.upload_video_enable, true),
    videoMaxSize: numeric(s.upload_video_max_size, 100),
  };
}

export function footerInfo(s: RawSettings) {
  return {
    copyright: text(s.footer_copyright),
    email: text(s.footer_email),
    bugReport: text(s.footer_bug_report),
    feedback: text(s.footer_feedback),
    help: text(s.footer_help),
    privacy: text(s.footer_privacy),
    terms: text(s.footer_terms),
    contact: text(s.footer_contact),
    officialGroupQr: text(s.footer_official_group_qr),
  };
}

export function featureInfo(s: RawSettings) {
  return {
    comment: truthy(s.comment_enable, true),
    like: truthy(s.like_enable, true),
    favorite: truthy(s.favorite_enable, true),
    share: truthy(s.share_enable, true),
    vote: truthy(s.vote_enable, true),
    realname: truthy(s.realname_enable, false),
    realnameAuto: text(s.realname_provider, 'manual') === 'aliyun',
    captcha: truthy(s.captcha_enable, false),
    captchaType: (s.captcha_type || 'image') === 'slider' ? 'slider' : 'image',
    captchaLogin: truthy(s.captcha_login, false),
    captchaRegister: truthy(s.captcha_register, false),
    secretWall: truthy(s.secret_wall_enable, true),
    register: truthy(s.register_enabled, true),
    registerEmailVerify: truthy(s.register_email_verify, true),
    registerAudit: truthy(s.register_audit, false),
    realnameForce: truthy(s.realname_force, false),
    codeLogin: truthy(s.code_login_enable, true),
    oauthQq: Boolean(text(s.oauth_qq_appid) && text(s.oauth_qq_appkey)),
    // 内容链接新窗口打开：只影响指向详情页的链接（/article /work /video /detail），
    // 导航、分类、标签、作者主页仍走站内路由，否则整个站会变成开一堆标签页。
    linkBlank: truthy(s.link_target_blank, false),
    // 站长代发邮箱与创作者云盘配额（认证+实名后赠送）
    webmasterEmail: text(s.webmaster_email),
    creatorQuotaMb: numeric(s.creator_quota_mb, 10240),
  };
}

/** 内容模块化：页面 → 主栏 / 侧栏积木布局 */
export function blocksInfo(s: RawSettings): BlockConfig {
  return parseBlockConfig(s.page_blocks);
}

/** 顶部导航右上角小标签配置（按页面 key 索引，路径改名后标签不丢） */
export function navBadgesInfo(s: RawSettings): Record<string, NavBadge> {
  return parseNavBadgesByKey(s.nav_badges);
}

/**
 * 页面管理：各页面路径 / 是否开放 / 站点首页。
 *
 * 下发给前台的是瘦身版（只有 path + enabled + home），后台读的是原始 JSON 自己解析，
 * 避免 init 把 note 这类后台文案也捎带出去。设置缺失或损坏都会回落默认值，
 * 所以老库升级上来不需要跑迁移脚本。
 */
export function pagesInfo(s: RawSettings): PublicPageConfig {
  return publicPageConfig(parsePageConfig(s.page_config, s.home_page));
}

/**
 * 顶部导航栏（后台「页面管理 → 导航栏设置」）：
 * 优先读取 settings.nav_config；未保存过或数据损坏时按页面配置生成默认导航，
 * 兼容升级前已配置的旧 nav_badges 小徽标。
 */
export function navInfo(s: RawSettings): NavItemConfig[] {
  const pageConfig = parsePageConfig(s.page_config, s.home_page);
  const parsed = parseNavConfig(s.nav_config);
  if (parsed) return parsed;
  return defaultNavConfig(pageConfig, parseNavBadgesByKey(s.nav_badges), {
    hideBottle: !truthy(s.secret_wall_enable, true),
  });
}

/**
 * 页头 / 页脚自定义代码。
 *
 * 这是全站唯一允许管理员写入可执行 JS 的通道（协议正文入库前会走 cleanHtml 净化），
 * 属于高危配置：写入权限在后端限定为超管，见 api/admin/[...path]/route.ts。
 * 这里只做读取，不做任何清洗 —— 清洗会破坏统计代码、验证标签这类正当用法。
 */
export function customCodeInfo(s: RawSettings) {
  const enable = truthy(s.custom_code_enable, false);
  return {
    enable,
    // 关闭时不下发内容：这段代码最多 64KB，随 /api/common/init 每次传输毫无意义。
    // 内容仍在 DB 里，重新打开开关立刻恢复。
    head: enable ? text(s.custom_head_code) : '',
    footer: enable ? text(s.custom_footer_code) : '',
  };
}