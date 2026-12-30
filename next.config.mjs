/** @type {import('next').NextConfig} */
import os from 'node:os';

const DAY = 86400;
/** 浏览器强缓存 + 过期后后台_重新验证：缓存命中期内刷新页面零请求 */
const cache = (maxAge, swr) => [{ key: 'Cache-Control', value: `public, max-age=${maxAge}, stale-while-revalidate=${swr}` }];

/**
 * 开发期允许的跨源来源：dev 监听 0.0.0.0 后，用局域网 IP / 其它网段 IP 打开站点时，
 * Next 会拦截 /_next 资源与 HMR 的跨源请求（页面白屏、热更新失效）。
 * 这里自动收集本机所有非回环 IPv4（含 VMware 虚拟网卡、多网段），换网段 / 换 DHCP 地址无需改配置；
 * 另可用 DEV_ALLOWED_ORIGINS 环境变量追加自定义域名（逗号分隔）。
 */
const devOrigins = [
  '127.0.0.1',
  'localhost',
  ...Object.values(os.networkInterfaces())
    .flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal)
    .map((n) => n.address),
  ...String(process.env.DEV_ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
];

/** 页面 key → 物理路由前缀（与 src/lib/pages.ts 的 PAGE_META 一致） */
const PHYSICAL = {
  explore: '/explore',
  articles: '/articles',
  videos: '/videos',
  bottle: '/bottle',
  content: '/content',
  chat: '/chat',
  mine: '/mine',
  search: '/search',
  notifications: '/notifications',
  settings: '/settings',
};

/** 系统占用的路径前缀：自定义页面路径不许落在这里（与 src/lib/pages.ts 的 RESERVED_PATHS 对齐） */
const RESERVED_PREFIXES = [
  '/admin', '/api', '/uploads', '/brand', '/_next', '/static',
  '/login', '/register', '/forgot-password', '/403', '/404', '/500',
  '/article', '/work', '/detail', '/publish', '/article-publish', '/work-publish',
];

/**
 * 页面管理：读一次库，算出「自定义路径 → 物理路由」的映射。
 *
 * 例：图文页路径改成 /gallery 后，物理路由仍是 src/app/(site)/explore，
 * 需要两组规则：
 *   - rewrite：/gallery → /explore（访问新路径能出内容）
 *   - redirect：/explore → /gallery（老链接不失效，且一个页面只留一个地址）
 *
 * 不做动态路由 [[...slug]] 是因为那会让整站从 ○ Static 退化成 ƒ Dynamic。
 *
 * 为什么放在 next.config 而不是 middleware：middleware 里 rewrite 会和 App Router 的 RSC 预取
 * 互相打架 —— /gallery 的 RSC 请求被改写到 /explore 后，返回的 router tree 与地址栏不一致，
 * 客户端判定「需要硬刷新」并陷入循环（实测每 ~1.5s 整页重载一次）。
 * next.config 的 rewrites/redirects 在路由匹配层生效，RSC 与 HTML 走同一套规则，不会错位。
 *
 * 配置在启动 / 构建时读取一次：改完路径要重启服务（dev 改配置文件会自动重启）。
 * 这是有意的取舍 —— 每次请求查库会让所有页面退化成动态渲染。
 */
async function pageRouteMap() {
  const out = { rewrites: [], redirects: [] };
  let raw = null;
  try {
    const { query } = await import('./src/lib/db.js').catch(() => import('./src/lib/db.ts'));
    const rows = await query("SELECT skey, svalue FROM settings WHERE skey IN ('page_config','home_page')");
    raw = Object.fromEntries(rows.map((r) => [r.skey, r.svalue ?? '']));
  } catch {
    // 构建期连不上库（CI 产物构建 / 只跑 build）：不生成规则，站点用默认路径照常运行
    return out;
  }
  // 全默认（最常见）时 page_config 为空，直接跳过，一个多余规则都不加
  if (!raw?.page_config) return out;

  let config = {};
  try { config = JSON.parse(raw.page_config) || {}; } catch { config = {}; }

  const used = new Set();
  for (const [key, physical] of Object.entries(PHYSICAL)) {
    const item = config?.[key];
    const path = typeof item?.path === 'string' ? item.path.replace(/\/+$/, '') : '';
    // 空、未改、非法、与其他页撞车 —— 都跳过，交给 pages.ts 的兜底逻辑
    if (!path || path === physical || !path.startsWith('/') || used.has(path)) continue;
    // 新路径不能落在保留路径 / 物理路由上，否则会把别的系统拦走
    if (RESERVED_PREFIXES.some((r) => path === r || path.startsWith(`${r}/`))) continue;
    if (Object.values(PHYSICAL).includes(path)) continue;
    used.add(path);
    out.rewrites.push({ source: path, destination: physical });
    out.rewrites.push({ source: `${path}/:path*`, destination: `${physical}/:path*` });
    out.redirects.push({ source: physical, destination: path, permanent: true });
    out.redirects.push({ source: `${physical}/:path*`, destination: `${path}/:path*`, permanent: true });
  }
  return out;
}

const nextConfig = {
  // Docker 部署：输出自包含的 .next/standalone（含精简 node_modules）
  output: process.env.CMS_STANDALONE === '1' ? 'standalone' : undefined,
  allowedDevOrigins: devOrigins,
  serverExternalPackages: ['mysql2', 'bcryptjs', 'nodemailer', 'svg-captcha', 'sharp'],
  poweredByHeader: false,
  reactStrictMode: true,
  async rewrites() {
    const map = await pageRouteMap();
    return {
      beforeFiles: [],
      // afterFiles：先让物理路由和静态文件正常命中，再走自定义路径
      afterFiles: map.rewrites,
      // fallback：内置后台静态页（public/admin 是 SPA，任何子路径都要回 index.html）
      fallback: [
        { source: '/admin', destination: '/admin/index.html' },
        { source: '/admin/:path*', destination: '/admin/index.html' },
        // 启动后新上传的文件不在 public 启动快照里：静态未命中时按磁盘实时读（见 api/uploads/[...path]）
        { source: '/uploads/:path*', destination: '/api/uploads/:path*' },
      ],
    };
  },
  async redirects() {
    const map = await pageRouteMap();
    return map.redirects;
  },
  async headers() {
    // HTTPS 部署（COOKIE_SECURE=1 或 SITE_URL 为 https）时启用 HSTS；纯 HTTP 下不发，避免误锁浏览器
    const httpsOn = process.env.COOKIE_SECURE === '1' || (process.env.SITE_URL || '').startsWith('https://');
    return [
      // 全局安全响应头：禁 MIME sniff / 禁被嵌套（点击劫持）/ 收敛 referrer；CSP 先 Report-Only 观察
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          ...(httpsOn ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }] : []),
          { key: 'Content-Security-Policy-Report-Only', value: "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob: https:; frame-src https://player.bilibili.com https://www.bilibili.com; connect-src 'self' https:; font-src 'self' data:" },
        ],
      },
      // 内置静态资源（表情包 / 旧版素材 / 友链 logo）：1 天强缓存 + 7 天后台重验证
      ...['/admin/:path*', '/login'].map(source => ({ source, headers: [
        { key: 'Content-Security-Policy', value: "base-uri 'self'; object-src 'none'; frame-ancestors 'self'; script-src 'self' 'unsafe-inline'" },
      ] })),
      { source: '/emoji/:path*', headers: cache(DAY, 7 * DAY) },
      { source: '/old/:path*', headers: cache(DAY, 7 * DAY) },
      { source: '/links/:path*', headers: cache(DAY, 7 * DAY) },
      // 上传文件为 UUID 文件名，同 URL 内容不变：1 天强缓存 + 7 天后台重验证
      { source: '/uploads/:path*', headers: cache(DAY, 7 * DAY) },
      // N-04：uploads 内遗留 SVG 只允许作为图片子资源（<img> 不受 Content-Disposition 影响，正常渲染）；
      // 顶层导航强制下载，杜绝 SVG 作为活跃文档执行内嵌脚本（存储型 XSS 残留面）
      { source: '/uploads/:path(.*\\.[sS][vV][gG])', headers: [{ key: 'Content-Disposition', value: 'attachment' }] },
      // 品牌素材（看板娘 / 贴纸）开发期常调整：60s 强缓存 + 1h 后台重验证，兼顾刷新风暴与改动可见性
      { source: '/brand/:path*', headers: cache(60, 3600) },
      { source: '/brand/small/:name-v1.webp', headers: cache(365 * DAY, 365 * DAY) },
      { source: '/favicon.ico', headers: cache(DAY, 7 * DAY) },
      // 说明：/_next/static 生产环境由 Next 自动加 immutable 长缓存；开发环境保持 no-store 以保障 HMR。
      // 接口缓存由 lib/http 统一控制：默认 no-store（含登录态），纯公开接口在路由内显式声明 PUBLIC_CACHE_HEADERS。
      // HTML 文档保持动态不缓存，避免串号 / 数据过期。
    ];
  },
};

export default nextConfig;
