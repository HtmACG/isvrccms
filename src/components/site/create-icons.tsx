/* 投稿入口高质量 SVG 图标（双色填充风格，对齐掘金创作菜单的彩色图标语言）。
   纯手工矢量、无第三方图标库依赖；固定品牌色相，浅/深色模式下均清晰可读。
   每个图标 = 主色实心剪影 + 同色浅调层次 + 白色细节，24×24 网格、圆角几何。 */

type IconProps = { className?: string };

const base = {
  viewBox: '0 0 24 24',
  fill: 'none',
  xmlns: 'http://www.w3.org/2000/svg',
  'aria-hidden': true as const,
  focusable: 'false' as const,
  shapeRendering: 'geometricPrecision' as const,
};

/** 文章 · 品牌蓝：折角文档 + 白色文本行 */
export function ArticleCreateIcon({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M5 4a1.5 1.5 0 0 1 1.5-1.5h7.7L19 7.3V20a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 20V4Z" fill="#1e80ff" />
      <path d="M14.2 2.5v3.3a1.5 1.5 0 0 0 1.5 1.5H19L14.2 2.5Z" fill="#fff" fillOpacity=".45" />
      <rect x="7.6" y="10.6" width="8.8" height="1.6" rx=".8" fill="#fff" />
      <rect x="7.6" y="14" width="6.4" height="1.6" rx=".8" fill="#fff" />
      <rect x="7.6" y="17.4" width="4.4" height="1.6" rx=".8" fill="#fff" fillOpacity=".7" />
    </svg>
  );
}

/** 动态 · 翠绿：对话气泡 + 三点，分享此刻想法 */
export function MomentCreateIcon({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <path d="M12 3C6.75 3 2.5 6.58 2.5 11c0 2.4 1.26 4.55 3.25 6.02L5 20.6a.6.6 0 0 0 .9.63l3.6-2.06c.8.15 1.63.23 2.5.23 5.25 0 9.5-3.58 9.5-8S17.25 3 12 3Z" fill="#00b96b" />
      <circle cx="8.1" cy="11" r="1.25" fill="#fff" />
      <circle cx="12" cy="11" r="1.25" fill="#fff" />
      <circle cx="15.9" cy="11" r="1.25" fill="#fff" fillOpacity=".75" />
    </svg>
  );
}

/** 图文 · 紫罗兰：叠放照片 + 山形与太阳 */
export function ImagesCreateIcon({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <rect x="8" y="2.5" width="13.5" height="11" rx="2" fill="#7b61ff" fillOpacity=".35" />
      <rect x="2.5" y="7" width="15" height="11.5" rx="2" fill="#7b61ff" />
      <circle cx="6.6" cy="10.6" r="1.3" fill="#fff" />
      <path d="M4.6 16.6l3.1-3.5 2.5 2.6 2.2-2.4 3 3.3a.4.4 0 0 1-.3.66H4.9a.4.4 0 0 1-.3-.66Z" fill="#fff" fillOpacity=".92" />
    </svg>
  );
}

/** 视频 · 暖橙：圆角播放屏 + 白色播放键 */
export function VideoCreateIcon({ className }: IconProps) {
  return (
    <svg {...base} className={className}>
      <rect x="2.5" y="4" width="19" height="16" rx="3" fill="#ff7d00" />
      <circle cx="5.6" cy="6.7" r=".9" fill="#fff" fillOpacity=".55" />
      <circle cx="8.6" cy="6.7" r=".9" fill="#fff" fillOpacity=".55" />
      <path d="M10.2 9.4v6.2a.6.6 0 0 0 .92.5l4.9-3.1a.6.6 0 0 0 0-1l-4.9-3.1a.6.6 0 0 0-.92.5Z" fill="#fff" />
    </svg>
  );
}