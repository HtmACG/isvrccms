'use client';
import * as React from 'react';
import { startLazyMedia } from '@/lib/lazy-media';

/**
 * 全局媒体懒加载开关：不渲染任何 DOM，只负责在客户端启动观察器。
 * 放在 Providers 最外层，全站（前台 + 后台）一次性生效。
 */
export function LazyMediaProvider({ children }: { children: React.ReactNode }) {
  React.useEffect(() => startLazyMedia(), []);
  return <>{children}</>;
}
