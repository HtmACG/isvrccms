import { siteData } from '@/lib/seo';
import type { SiteInit } from '@/lib/types';
import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Providers } from '@/components/providers';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const {site} = await siteData();
  const name = site.browserTitle || site.name;
  return {
    title: { default: name, template: '%s - ' + name },
    description: site.description || site.slogan || name,
    robots: { index: false, follow: false },
    icons: { icon: site.favicon || '/brand/logo.png' },
  };
}

/* 移动端 / 小程序 web-view 嵌入：覆盖安全区，允许双指缩放 */
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const init = await siteData();
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: "try{if(localStorage.getItem('isvrc_theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}" }} />
      </head>
      <body>
        <Providers initialSite={{ ...init, user: null } as SiteInit}>{children}</Providers>
      </body>
    </html>
  );
}