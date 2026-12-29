'use client';
import * as React from 'react';
import Link from 'next/link';
import { ArrowUpRight, Globe } from 'lucide-react';
import { useSite } from '@/components/site-provider';
import { usePages } from '@/components/use-pages';
import { Button } from '@/components/ui/button';

/** 外链防诈骗提示页：/leave?url=<目标地址>。由全站外链拦截（ExternalLinkGuard）新开本页，
 *  展示去向与防诈骗提醒，确认后才在当前页前往目标站（本页已是新标签页，不再二次开窗）。
 *  版式：无卡片，内容直接铺在页面背景上，配看板娘（警惕手势）装饰。 */
export function LeaveClient() {
  const site = useSite();
  const pages = usePages();
  const [url, setUrl] = React.useState<string | null>(null);
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get('url') || '';
    try {
      const target = new URL(raw);
      if (/^https?:$/.test(target.protocol)) {
        // 站内地址无需提醒，直接放行
        if (target.origin === window.location.origin) { window.location.replace(target.href); return; }
        setUrl(target.href);
      }
    } catch { /* 无效链接按空处理 */ }
    setReady(true);
  }, []);

  if (!ready) return null;
  const siteName = site?.site.name || '本站';
  let host = '';
  try { host = url ? new URL(url).host : ''; } catch { host = ''; }

  return (
    <div className="page-wrap flex min-h-[60dvh] flex-col items-center justify-center py-10 text-center">
      {url ? (
        <div className="flex w-full max-w-lg flex-col items-center">
          <img src="/brand/small/stickers/guard.webp" alt="" className="h-40 w-auto select-none md:h-48" draggable={false} />
          <h1 className="mt-3 text-xl font-bold">即将离开{siteName}</h1>
          <p className="mt-1.5 text-[13px] text-muted-foreground">接下来要去的是外部网站，临走前看一眼去向</p>

          <div className="mt-5 flex w-full items-center justify-center gap-1.5">
            <Globe className="size-4 shrink-0 text-primary" />
            <span className="truncate text-[15px] font-semibold">{host}</span>
          </div>
          <p className="mt-1.5 w-full break-all font-mono text-[11px] leading-4 text-muted-foreground">{url}</p>

          <p className="mt-4 text-xs leading-6 text-muted-foreground">
            该链接非 {siteName} 官方链接，请注意甄别信息，保护个人账号及财产安全：别在陌生页面输入账号密码，凡是要求转账、充值、交保证金的，都是诈骗。
          </p>

          <div className="mt-6 flex w-full max-w-xs gap-3">
            <Button asChild variant="outline" className="h-10 flex-1"><Link href={pages.homePath}>返回本站</Link></Button>
            <Button className="h-10 flex-1" onClick={() => { window.location.href = url; }}>继续访问<ArrowUpRight className="size-3.5" /></Button>
          </div>
        </div>
      ) : (
        <div className="flex w-full max-w-lg flex-col items-center">
          <img src="/brand/lost.png" alt="" className="h-40 w-auto select-none" draggable={false} />
          <h1 className="mt-3 text-xl font-bold">链接无效或已失效</h1>
          <p className="mt-2 text-xs leading-6 text-muted-foreground">没有识别到要访问的外部地址，返回本站继续逛逛吧。</p>
          <Button asChild className="mt-6 h-10 px-8"><Link href={pages.homePath}>返回本站</Link></Button>
        </div>
      )}
    </div>
  );
}