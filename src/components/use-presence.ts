'use client';
import * as React from 'react';

/** 开合Presence：open 变 false 后仍保留挂载一小段时间，让退出动画播完再卸载。
 *  返回 mounted（是否渲染）与 state（'open' | 'closed'，供 data-state 驱动 CSS 动画）。 */
export function usePresence(open: boolean, exitMs = 160) {
  const [mounted, setMounted] = React.useState(open);
  React.useEffect(() => {
    if (open) { setMounted(true); return; }
    if (!mounted) return;
    const t = window.setTimeout(() => setMounted(false), exitMs);
    return () => window.clearTimeout(t);
  }, [open, mounted, exitMs]);
  return { mounted, state: open ? 'open' : 'closed' } as const;
}