import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Providers } from '@/components/providers';

export const metadata: Metadata = {
  // 实际浏览器标签标题由后台「浏览器标签标题」(site_browser_title) 下发给 SiteTitleSync 动态写入；
  // 这里是构建期静态兜底与子页面标题模板（如 /leave 的「外链安全提示 - …」）。
  title: { default: 'IsvrcCMS', template: '%s - IsvrcCMS' },
  description: 'IsvrcCMS',
  icons: { icon: '/brand/logo.png' },
};

/* 移动端 / 小程序 web-view 嵌入：禁双击缩放、覆盖刘海安全区 */
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: "try{if(localStorage.getItem('isvrc_theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}" }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}