'use client';
import * as React from 'react';

/** 接近视口才返回 true（提前 margin 像素触发，触发后保持 true）。
 *  用于首屏以下积木/侧栏卡片的按需加载：挂载时不发请求，滚到附近才拉数据。 */
export function useNearView<T extends HTMLElement>(margin = 240) {
  const ref = React.useRef<T | null>(null);
  const [near, setNear] = React.useState(false);
  React.useEffect(() => {
    if (near) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); }
      },
      { rootMargin: `${margin}px 0px` },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [near, margin]);
  return { ref, near } as const;
}