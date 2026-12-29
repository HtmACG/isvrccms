'use client';

import { useSyncExternalStore } from 'react';

const read = () => document.documentElement.classList.contains('dark');
const subscribe = (notify: () => void) => {
  window.addEventListener('isvrc:theme', notify);
  return () => window.removeEventListener('isvrc:theme', notify);
};

function setDark(on: boolean) {
  document.documentElement.classList.toggle('dark', on);
  window.dispatchEvent(new Event('isvrc:theme'));
  try {
    localStorage.setItem('isvrc_theme', on ? 'dark' : 'light');
  } catch {
    // 浏览器禁用站点存储时仍可在当前页面切换。
  }
}

export function useDarkMode() {
  return [useSyncExternalStore(subscribe, read, () => false), setDark] as const;
}
