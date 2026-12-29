'use client';
import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * 侧栏小工具滚动容器：
 * - 小工具完整渲染、不做 max-height / overflow-y 内部裁切；
 * - 矮于可视区的小工具在顶部（73px）吸附跟随；
 * - 高于可视区的小工具先随页面自然上滑，等小工具底部滑到视口底边上方 12px 后停止跟随（吸底），
 *   主内容仍可继续滚动；窗口/内容高度变化时重新计算吸附位置。
 */
export const STICKY_TOP = 73;
const BOTTOM_GAP = 12;

export function StickySide({ children, className, ...props }: React.HTMLAttributes<HTMLElement> & { children: React.ReactNode }) {
  const ref = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const height = el.getBoundingClientRect().height;
        if (!height) return;
        const viewport = Math.round(window.visualViewport?.height || window.innerHeight || document.documentElement.clientHeight);
        // 高于可用视区：top 为负值，使小工具底部恰好停在视口底部上方；矮于视区：按常规吸顶
        const top = Math.min(STICKY_TOP, Math.round(viewport - BOTTOM_GAP - height));
        el.style.top = `${top}px`;
      });
    };
    update();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    ro?.observe(el);
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);
  return <aside ref={ref} data-sticky-side className={cn('sticky-side', className)} {...props}>{children}</aside>;
}