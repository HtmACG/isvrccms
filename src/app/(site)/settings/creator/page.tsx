'use client';
import { CircleCheck } from 'lucide-react';
import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, BadgeCheck, Cloud, Gift, Mail, PenLine, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '@/components/auth-provider';
import { useLoginDialog } from '@/components/site/login-dialog';
import { CreatorCertPanel } from '@/components/site/creator-cert-panel';
import { api } from '@/lib/client';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type CertInfo = {
  enabled?: boolean;
  eligibility?: { ok: boolean; days: number; reasons: string[] };
  minAgeDays?: number;
  quotaMb?: number;
  webmasterEmail?: string;
  certApproved?: boolean;
  realnameApproved?: boolean;
  application?: { status: number } | null;
};

const BENEFITS = [
  { icon: Cloud, tint: 'text-sky-600 bg-sky-500/10', title: '10G 媒体云盘', desc: '认证+实名后赠送专属空间' },
  { icon: BadgeCheck, tint: 'text-[#7b61ff] bg-[#7b61ff]/10', title: '创作者专有徽标', desc: '全站展示的身份标识' },
  { icon: PenLine, tint: 'text-[#1e80ff] bg-[#1e80ff]/10', title: '全类型投稿', desc: '图文 / 视频 / 文章全开放' },
  { icon: Mail, tint: 'text-[#ff7d00] bg-[#ff7d00]/10', title: '站长邮件代发', desc: '文章/图文可邮件委托代发' },
];

export default function CreatorCertPage() {
  const { user, loading } = useAuth();
  const { openLogin } = useLoginDialog();
  const [info, setInfo] = React.useState<CertInfo | null>(null);
  React.useEffect(() => {
    if (!user) return;
    api<CertInfo>('/me/creator-cert').then(setInfo).catch(() => setInfo({}));
  }, [user]);

  if (loading) return null;
  if (!user) {
    return (
      <div className="page-wrap max-w-3xl py-10 text-center">
        <Sparkles className="mx-auto size-8 text-primary" />
        <p className="mt-3 text-sm text-muted-foreground">登录后即可申请创作者认证，解锁 10G 云盘与专有徽标</p>
        <Button className="mt-4" onClick={() => openLogin('/settings/creator')}>登录 / 注册</Button>
      </div>
    );
  }

  const quotaGb = Math.round((info?.quotaMb ?? 10240) / 1024);
  const elig = info?.eligibility;
  const minDays = info?.minAgeDays ?? 7;

  return (
    <div className="page-wrap max-w-3xl py-4">
      <Link href="/settings" className="mb-3 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" />返回个人设置</Link>

      {/* 主视觉：看板娘立绘 + 权益 tiles */}
      <section className="card-surface relative overflow-hidden p-6">
        <div className="pointer-events-none absolute -right-10 -top-12 size-44 rounded-full bg-primary/5" />
        <div className="pointer-events-none absolute right-40 top-8 size-3 rounded-full bg-[#7b61ff]/20" />
        <div className="pointer-events-none absolute right-8 top-24 size-2 rounded-full bg-[#ff7d00]/25" />
        <div className="relative flex items-end gap-4">
          <div className="min-w-0 flex-1 pb-1">
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary"><Sparkles className="size-3" />创作者计划</span>
            <h1 className="mt-2 text-xl font-bold tracking-tight">成为创作者，开启你的创作之旅</h1>
            <p className="mt-1.5 text-xs leading-5 text-muted-foreground">通过创作者认证与实名认证后，即可解锁媒体云盘、专有徽标与全类型投稿权限</p>
          </div>
          <img src="/brand/mascot.png" alt="看板娘" className="hidden h-36 w-auto shrink-0 select-none sm:block" draggable={false} />
        </div>
        <div className="relative mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {BENEFITS.map((b) => (
            <div key={b.title} className="rounded-md border border-border bg-card p-3">
              <span className={cn('grid size-8 place-items-center rounded-md', b.tint)}><b.icon className="size-4" /></span>
              <p className="mt-2 text-xs font-semibold">{b.title === '10G 媒体云盘' ? `${quotaGb}G 媒体云盘` : b.title}</p>
              <p className="mt-0.5 text-[10px] leading-4 text-muted-foreground">{b.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 申请资格 */}
      {elig ? (
        <div className={cn('mt-3 flex items-start gap-2 rounded-md border px-3.5 py-3 text-xs leading-5', elig.ok ? 'border-emerald-500/30 bg-emerald-500/5 text-emerald-700' : 'border-amber-500/30 bg-amber-500/5 text-amber-700')}>
          <ShieldCheck className="mt-0.5 size-4 shrink-0" />
          <div>
            {elig.ok ? <p className="font-medium"><CircleCheck aria-hidden className="mr-1.5 inline-block size-4" />已满足申请条件，可以提交认证</p> : <p className="font-medium">暂不满足申请条件：</p>}
            {!elig.ok ? <ul className="mt-1 list-disc space-y-0.5 pl-4">{elig.reasons.map((r) => <li key={r}>{r}</li>)}</ul> : null}
            <p className="mt-1 opacity-80">当前注册时长 {elig.days} 天（需满 {minDays} 天）。</p>
          </div>
        </div>
      ) : null}

      {/* 认证表单 / 状态 */}
      <div className="mt-3"><CreatorCertPanel /></div>

      {/* 规则详解 */}
      <section className="card-surface mt-3 p-5">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold"><Gift className="size-4 text-primary" />创作者规则详解</h2>
        <ul className="mt-3 space-y-2 text-xs leading-5 text-muted-foreground">
          <li className="flex gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary/60" />申请条件：注册账号满 {minDays} 天，且无违规行为（无被核实举报、非小黑屋/封禁状态）。</li>
          <li className="flex gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary/60" />提交创作者认证申请并通过管理员审核，再完成实名认证（姓名+身份证号），二者均通过后正式成为创作者。</li>
          <li className="flex gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary/60" />成为创作者即赠送 {quotaGb}G 媒体云盘空间、创作者专有徽标，并开放图文/视频/文章投稿与媒体上传。</li>
          <li className="flex gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[#00b96b]/70" />论坛发帖（动态）无需创作者认证，但仅能发布纯文本，且所有内容仍需经过内容审核后方可展示。</li>
          <li className="flex gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[#00b96b]/70" />论坛发帖如需携带图片/视频等媒体，仍须先完成创作者认证；未认证用户发布带媒体内容将被拦截。</li>
          <li className="flex gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary/60" />请遵守社区规则发布原创或已授权内容，违规将被取消创作者权益并按规定处理。</li>
        </ul>
      </section>

      {/* 站长代发 */}
      <section className="card-surface mt-3 flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-md bg-[#ff7d00]/10 text-[#ff7d00]"><Mail className="size-4" /></span>
          <div>
            <h2 className="text-sm font-semibold">站长邮件代发</h2>
            <p className="mt-0.5 text-xs leading-5 text-muted-foreground">不方便自行投稿？把文章或图文发送到站长邮箱，由站长审核后为你代发</p>
            {info?.webmasterEmail ? <p className="mt-1 text-xs font-medium text-foreground/80">{info.webmasterEmail}</p> : <p className="mt-1 text-xs text-muted-foreground">站长暂未配置代发邮箱</p>}
          </div>
        </div>
        {info?.webmasterEmail ? (
          <a href={`mailto:${info.webmasterEmail}?subject=${encodeURIComponent('投稿代发申请')}`} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground hover:bg-primary/90"><Mail className="size-3.5" />邮件投稿给站长</a>
        ) : null}
      </section>
    </div>
  );
}