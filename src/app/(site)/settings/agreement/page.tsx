'use client';
import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { useSite } from '@/components/site-provider';
import { RichContent } from '@/components/rich-content';
import { cn } from '@/lib/utils';

const tabs = [['service', '服务协议'], ['privacy', '隐私政策'], ['rules', '社区规则'], ['cancel', '账户注销']] as const;
type TabKey = (typeof tabs)[number][0];
export default function AgreementPage() {
  return (
    <React.Suspense fallback={<div className="page-wrap max-w-3xl py-4"><div className="card-surface p-4 text-xs text-muted-foreground sm:p-5">加载中…</div></div>}>
      <AgreementInner />
    </React.Suspense>
  );
}

function AgreementInner() {
  const site = useSite();
  const initial = (useSearchParams().get('tab') || 'service') as TabKey;
  const [tab, setTab] = React.useState<TabKey>(tabs.some(([k]) => k === initial) ? initial : 'service');
  const text = site?.agreement?.[tab] || fallback[tab];
  return (
    <div className="page-wrap max-w-3xl py-4">
      <div className="mb-3 flex items-center gap-2"><Link href="/settings" className="card-surface rounded-md p-1.5"><ArrowLeft className="size-4" /></Link><h1 className="text-lg font-bold">协议与规则</h1></div>
      {/* 展示容器直接复用文章卡片：card-surface p-4 sm:p-5 + RichContent，与文章详情同一套渲染，不另写格式代码 */}
      <div className="card-surface p-4 sm:p-5">
        <div className="flex overflow-x-auto border-b border-border pb-3">{tabs.map(([key, label]) => <button key={key} onClick={() => setTab(key)} className={cn('shrink-0 rounded-md px-3 py-1.5 text-xs max-md:py-2.5', tab === key ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground')}>{label}</button>)}</div>
        <RichContent html={text} className="rich-text mt-4" />
      </div>
    </div>
  );
}

const fallback: Record<string, string> = {
  service: '<h2>服务协议</h2><p>欢迎使用 InkCharmSeerPro。使用本平台即表示你同意遵守本协议及社区规则。平台提供内容发布、交流互动等功能，用户应合法、友善地使用服务。</p><p>用户对自己发布的内容负责，不得发布违法违规、侵权、骚扰或其他不当信息。平台有权对违规内容进行处理。</p>',
  privacy: '<h2>隐私政策</h2><p>我们重视你的个人信息保护。平台仅收集提供服务所必需的信息，并采取合理措施保护数据安全。</p><p>未经你的同意，我们不会向第三方出售你的个人信息。你可随时在设置中管理隐私选项。</p>',
  rules: '<h2>社区规则</h2><p>请尊重每一位创作者与社区成员。禁止人身攻击、歧视、骚扰、恶意引战、广告 spam 和侵权内容。</p><p>发现违规内容可使用举报功能，审核团队会尽快处理。</p>',
  cancel: '<h2>账户注销</h2><p>如需注销账户，请联系站点管理员。注销后账号资料将被删除或匿名化，已发布内容可能保留以维护社区讨论完整性。</p>',
};
