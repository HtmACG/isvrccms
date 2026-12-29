'use client';
import Link from 'next/link';
import { useSite } from '@/components/site-provider';
import { FooterSkeleton } from '@/components/skeletons';
import { cn } from '@/lib/utils';

/** ICP 备案图标：使用用户提供的现成 SVG 资产（public/beian/icp.svg），不自行绘制或修改路径 */
function IcpBeianIcon() {
  return <img src="/beian/icp.svg" alt="" width={16} height={16} className="size-4 shrink-0 object-contain" aria-hidden="true" />;
}

/** 公安备案图标：使用用户提供的现成 SVG 资产（public/beian/police.svg） */
function PoliceBeianIcon() {
  return <img src="/beian/police.svg" alt="" width={16} height={16} className="size-4 shrink-0 object-contain" aria-hidden="true" />;
}

/* 简洁页脚：深炭底色 + 左侧站点 Logo/右侧功能链接，分割线下版权与备案信息；全站（含登录/注册页）统一渲染 */
export function Footer() {
  const site = useSite();
  // init 未返回时先渲染同构骨架，避免硬编码兜底文案闪变后再换成后台配置
  if (!site) return <FooterSkeleton />;
  const f = site?.footer || {};
  // 页脚固定深色底：优先使用后台配置的深色 Logo；未配置深色 Logo 时将默认黑 Logo 做单色反白，保证可读
  const logo = site?.site.logoDark || site?.site.logoLight || site?.site.logo;
  const invertLogo = !site?.site.logoDark;
  const links: [string, string][] = [
    ['FAQ', '/faq'],
    ['匿名留言', '/bottle'],
    ['小黑屋', '/blackhouse'],
    ['友情链接', '/links'],
    ['协议', '/settings/agreement'],
    ['站点地图', '/sitemap.xml'],
    ['RSS', '/rss.xml'],
  ];
  // 后台「页面设置 → 页脚设置」配置的链接：填写后才展示
  const extra: [string, string][] = [];
  if (f.help) extra.push(['帮助中心', f.help]);
  if (f.privacy) extra.push(['隐私政策', f.privacy]);
  if (f.terms) extra.push(['服务条款', f.terms]);
  if (f.contact) extra.push(['联系我们', f.contact]);
  if (f.feedback) extra.push(['意见反馈', f.feedback]);
  if (f.bugReport) extra.push(['漏洞反馈', f.bugReport]);
  if (f.email) extra.push(['联系邮箱', `mailto:${f.email}`]);
  if (f.officialGroupQr) extra.push(['官方交流群', f.officialGroupQr]);
  const isExternal = (href: string) => /^(https?:|mailto:)/.test(href);
  return (
    <footer className="site-footer mt-10 border-t max-md:hidden">
      <div className="page-wrap py-8">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            {logo ? (
              <img src={logo} alt={site?.site.name || 'IsvrcCMS'} className={cn('h-8 object-contain', site?.site.logoMode === 'image' ? 'max-w-[220px]' : 'max-w-[160px]', invertLogo && 'footer-logo-mono')} />
            ) : (
              <p className="text-[13px] font-semibold">{site?.site.name || 'IsvrcCMS'}</p>
            )}
            <p className="mt-1 text-xs text-muted-foreground">{site?.site.description || '记录与分享每一份热爱'}</p>
          </div>
          <nav className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
            {[...links, ...extra].map(([label, href]) => isExternal(href) || href.endsWith('.xml')
              ? <a key={label} href={href} target={href.startsWith('mailto:') ? undefined : '_blank'} rel="noreferrer" className="transition-colors hover:text-foreground">{label}</a>
              : <Link key={label} href={href} className="transition-colors hover:text-foreground">{label}</Link>)}
          </nav>
        </div>
        <div className="mt-6 border-t border-border pt-4 text-[11px] leading-6 text-muted-foreground">
          <p>{f.copyright || `Copyright © 2024-${new Date().getFullYear()} ${site?.site.name || 'InkCharmSeerPro'} All Rights Reserved.`}</p>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {site?.site.icp ? (
              <a href="https://beian.miit.gov.cn/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground">
                <IcpBeianIcon />{site.site.icp}
              </a>
            ) : null}
            {site?.site.police ? (
              <a href="https://beian.mps.gov.cn/" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground">
                <PoliceBeianIcon />{site.site.police}
              </a>
            ) : null}
            {(site?.site.licenses || []).map((l) => l.url
              ? <a key={l.text} href={l.url} target="_blank" rel="noreferrer" className="transition-colors hover:text-foreground">{l.text}</a>
              : <span key={l.text}>{l.text}</span>)}
          </p>
        </div>
      </div>
    </footer>
  );
}
