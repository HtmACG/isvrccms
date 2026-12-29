'use client';
import * as React from 'react';
import { useSite } from '@/components/site-provider';

/**
 * 「站点信息 → 新窗口打开」：内容详情链接改为在新标签页打开。
 *
 * 为什么用全局捕获而不是逐个 <Link target="_blank">：
 * 内容入口分散在 PostCard / content-list / work-grid / widgets / 个人主页回复列表等处，
 * 逐个加 target 一定会漏（新增组件时更没人记得）。这里在 document 捕获阶段统一判断，
 * 只认指向详情页的同源链接，导航、分类、标签、作者主页保持站内路由。
 *
 * 三个必须放行的例外：
 * 1. data-inplace：应用层自己要就地弹窗（桌面端图文预览），拦了会「弹窗 + 新窗口」双开；
 * 2. 修饰键 / 中键：浏览器原生就是新窗口或新标签页，交回默认行为；
 * 3. 外链：由 ExternalLinkGuard 统一做离开提示，这里不碰。
 */
const CONTENT_PATH = /^\/(article|work|video|detail)\//;

/** 小程序 / 微信 / 钉钉等内置浏览器不支持新开窗口，只能同窗跳转 */
function inWebView() {
  const ua = navigator.userAgent;
  return /miniProgram/i.test(ua) || /MicroMessenger/i.test(ua) || /AliApp|DingTalk|QQ\//i.test(ua);
}

export function OpenInNewTab() {
  const site = useSite();
  const enabled = site?.features?.linkBlank === true;

  React.useEffect(() => {
    if (!enabled) return;

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      // 用户自己按了 Ctrl / Cmd / Shift，或用了中键：浏览器已经会开新窗口，别重复处理
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

      const anchor = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.hasAttribute('download')) return;
      if (anchor.dataset.inplace === '1') return;
      if (anchor.target && anchor.target !== '_self') return;

      let url: URL;
      try {
        url = new URL(anchor.href, location.href);
      } catch {
        return;
      }
      if (!/^https?:$/.test(url.protocol)) return;
      if (url.origin !== location.origin) return;
      if (!CONTENT_PATH.test(url.pathname)) return;

      e.preventDefault();

      if (inWebView()) {
        location.href = url.href;
        return;
      }
      // 同源新窗口不需要 noopener；返回值能区分「被拦截」——拦截时退回同窗跳转，别让点击没反应
      const opened = window.open(url.href, '_blank');
      if (!opened) location.href = url.href;
    };

    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [enabled]);

  return null;
}
