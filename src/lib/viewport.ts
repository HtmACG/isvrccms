'use client';
/**
 * 全站唯一的视口尺寸检测源（手机模式 ↔ 桌面模式）：
 * - 边界单一：宽度 < 768 为手机模式，与 Tailwind md、chat.css 767.98px 同口径；
 * - matchMedia 监听 resize 实时切换，同一页面内就地换形态，严禁为手机/PC 拆独立路由或页面文件；
 * - SSR 快照为桌面态，客户端挂载后按真实尺寸切换；纯布局类断言仍用同边界 CSS 兜底首帧。
 */
import { useSyncExternalStore } from 'react';

export const MOBILE_BREAKPOINT = 768;
export const MOBILE_MEDIA_QUERY = `(max-width: ${MOBILE_BREAKPOINT - 0.02}px)`;

function subscribe(callback: () => void) {
  const mql = window.matchMedia(MOBILE_MEDIA_QUERY);
  mql.addEventListener('change', callback);
  return () => mql.removeEventListener('change', callback);
}
const getSnapshot = () => window.matchMedia(MOBILE_MEDIA_QUERY).matches;
const getServerSnapshot = () => false;

/** 手机模式判定（实时响应窗口尺寸变化） */
export function useIsMobile() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}