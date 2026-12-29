'use client';
import * as React from 'react';
import { useSite } from '@/components/site-provider';

/**
 * 前台字体设置的应用点。
 *
 * 后台「系统设置 → 站点信息 → 字体」保存后，随 /api/common/init 下发已解析好的
 * 完整 font-family 串，这里只负责写 CSS 变量 —— 不下载任何字体文件、不额外发请求。
 *
 * 为什么用变量间接层（--site-font-sans）而不是直接改 --font-sans：
 * Tailwind v4 的 `@theme inline` 会把 --font-sans 的**值**内联进 body 的 font-family，
 * 运行期改 --font-sans 对已经编译出的规则无效。所以 globals.css 里
 * `--font-sans: var(--site-font-sans)` 转了一手，这里改的是间接那层。
 *
 * 字号：写在 body 的 font-size 上（走 --site-font-size），不用 rem 缩放 ——
 * 缩放根字号会连带影响所有用 rem 的间距与圆角，容易把版式撑坏。
 */
export function FontSettings() {
  const site = useSite();
  const font = site?.font;

  React.useEffect(() => {
    const root = document.documentElement;
    if (!font) return;

    const set = (name: string, value: string | null | undefined) => {
      if (value) root.style.setProperty(name, value);
      else root.style.removeProperty(name);
    };

    // 后端总会下发解析好的栈（含默认值），所以这里基本走不到 remove 分支；
    // 但保留它，管理员从「楷体」改回「系统默认」时能干净地摘掉内联值。
    set('--site-font-sans', font.body);
    set('--site-font-heading', font.heading);
    set('--site-font-mono', font.mono);

    // 最终字号 = 基准字号 × 缩放比例。基准未设置时用 14px（与 globals.css 默认一致）
    const base = font.fontSize || 14;
    const scale = font.scale && Number.isFinite(font.scale) ? font.scale : 100;
    if (base !== 14 || scale !== 100) {
      const px = Math.round(base * (scale / 100) * 10) / 10;
      root.style.setProperty('--site-font-size', `${px}px`);
    } else {
      root.style.removeProperty('--site-font-size');
    }

    if (font.lineHeight) root.style.setProperty('--site-line-height', String(font.lineHeight));
    else root.style.removeProperty('--site-line-height');
  }, [font]);

  return null;
}
