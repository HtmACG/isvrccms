import type { Metadata } from 'next';
import { LeaveClient } from './leave-client';

/* 外链中转提示页：点击站外链接后新开本页展示防诈骗提醒，确认后再前往目标站。
   noindex 防收录；no-referrer 保证继续访问时不向外部站点泄露本站地址（等同 noreferrer）。 */
export const metadata: Metadata = {
  title: '外链安全提示',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function LeavePage() {
  return <LeaveClient />;
}