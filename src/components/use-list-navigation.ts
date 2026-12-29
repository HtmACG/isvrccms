'use client';

import * as React from 'react';
import { useSearchParams } from 'next/navigation';

// 同一列表内切换条件只更新当前历史项，返回键仍然回到上一页。
export function replaceFilters(changes: Record<string, string | number | null>) {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries(changes)) {
    if (!value || (key === 'page' && value === 1)) url.searchParams.delete(key);
    else url.searchParams.set(key, String(value));
  }
  if (location.href !== url.href) history.replaceState(null, '', url.href);
}

export function useListNavigation() {
  const params = useSearchParams();
  const n = Number(params.get('page'));
  const page = Number.isSafeInteger(n) && n > 0 && n <= Number.MAX_SAFE_INTEGER / 50 ? n : 1;
  return { params, page };
}

// 浏览器能恢复站内返回位置。整页刷新时需等异步列表撑开页面，再恢复本历史项的位置。
export function useListScroll(ready: boolean) {
  React.useEffect(() => {
    const save = () => history.replaceState({ ...history.state, listY: window.scrollY }, '');
    window.addEventListener('pagehide', save);
    return () => window.removeEventListener('pagehide', save);
  }, []);
  React.useLayoutEffect(() => {
    if (!ready || !Number.isFinite(history.state?.listY)) return;
    const { listY, ...state } = history.state;
    history.replaceState(state, '');
    window.scrollTo({ top: listY, behavior: 'instant' });
  }, [ready]);
}

export function useListSearch(keyword: string) {
  const [draft, setDraft] = React.useState(keyword);
  const [composing, setComposing] = React.useState(false);
  React.useEffect(() => setDraft(keyword), [keyword]);
  React.useEffect(() => {
    if (composing || draft.trim() === keyword) return;
    const timer = window.setTimeout(() => replaceFilters({ q: draft.trim(), page: null }), 300);
    return () => window.clearTimeout(timer);
  }, [draft, keyword, composing]);

  const input: React.InputHTMLAttributes<HTMLInputElement> = {
    value: draft,
    onChange: e => setDraft(e.currentTarget.value),
    onCompositionStart: () => setComposing(true),
    onCompositionEnd: e => { setDraft(e.currentTarget.value); setComposing(false); },
  };
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!composing && draft.trim() !== keyword) replaceFilters({ q: draft.trim(), page: null });
  }
  return { input, submit };
}
