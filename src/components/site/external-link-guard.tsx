'use client';
import * as React from 'react';

/**
 * 全站外链防诈骗拦截：捕获阶段拦截所有指向站外的 http(s) 链接点击，
 * 改为新开「/leave」中转提示页展示去向与防诈骗提醒，确认后才前往目标站（不再弹弹窗）。
 * 覆盖正文富文本、评论区、友情链接、页脚备案等一切外链入口。
 */
export function ExternalLinkGuard() {
  React.useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor || anchor.hasAttribute('download')) return;
      let target: URL;
      try { target = new URL(anchor.href, location.href); } catch { return; }
      if (!/^https?:$/.test(target.protocol) || target.origin === location.origin) return;
      e.preventDefault();
      const leave = `/leave?url=${encodeURIComponent(target.href)}`;
      /* 小程序 web-view / 微信等内置浏览器不支持新开窗口，改为同窗进入提示页（可返回） */
      const ua = navigator.userAgent;
      const inWebView = /miniProgram/i.test(ua) || /MicroMessenger/i.test(ua) || /AliApp|DingTalk|QQ\//i.test(ua);
      if (inWebView) window.location.href = leave;
      else window.open(leave, '_blank', 'noopener,noreferrer');
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, []);

  return null;
}