'use client';
import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, Clock3, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { api, post } from '@/lib/client';
import { formatDate } from '@/lib/utils';

/* 创作者认证申请面板：普通用户可在此选择认证类型、填写说明与材料并提交；
 * 提交后进入后台「认证审核」，通过后解锁云盘与创作者中心。各端共用 /settings/creator。 */

interface CertTemplate { id: number; name: string; code: string; description?: string | null; requirement?: string | null; need_materials?: number }
interface CertApplication { id: number; template_id: number; template_name?: string | null; reason?: string | null; materials?: string | null; status: string; review_remark?: string | null; reviewed_at?: string | null; created_at?: string }
interface CertRes { webmasterEmail?: string; isCreator: boolean; certified: boolean; role: string; application: CertApplication | null; templates: CertTemplate[]; certApproved?: boolean; realnameApproved?: boolean; eligibility?: { ok: boolean; days: number; reasons: string[] } }

export function CreatorCertPanel({ userId }: { userId: number }) {
  const q = useQuery({ queryKey: ['my-creator-cert', userId], queryFn: () => api<CertRes>('/me/creator-cert') });
  const data = q.data;
  const [templateId, setTemplateId] = React.useState<number | null>(null);
  const [reason, setReason] = React.useState('');
  const [materials, setMaterials] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (!templateId && data?.templates?.length) setTemplateId(data.templates[0].id);
  }, [data, templateId]);

  const selected = data?.templates?.find((t) => t.id === templateId) || null;
  const app = data?.application || null;
  const canApply = Boolean(data?.templates.length && !data.isCreator && !data.certApproved && (data.eligibility?.ok !== false) && (!app || app.status === 'rejected'));

  const submit = async () => {
    if (submitting) return;
    if (!selected) { toast.error('请选择认证类型'); return; }
    if (!reason.trim()) { toast.error('请填写申请说明'); return; }
    if (Number(selected.need_materials) && !materials.trim()) { toast.error('请填写证明材料'); return; }
    setSubmitting(true);
    try {
      await post('/me/creator-cert', { template_id: selected.id, reason: reason.trim(), materials: materials.trim() });
      toast.success('认证申请已提交，请等待审核');
      setReason('');
      setMaterials('');
      await q.refetch();
    } catch (e) { toast.error((e as Error).message); }
    finally { setSubmitting(false); }
  };

  if (q.isLoading) {
    return <div className="space-y-3"><Skeleton className="h-16 w-full rounded-md" /><Skeleton className="h-24 w-full rounded-md" /><Skeleton className="h-9 w-28 rounded-md" /></div>;
  }
  if (q.isError) {
    return <div className="rounded-lg bg-muted/40 px-4 py-3 text-xs text-muted-foreground">加载失败：{(q.error as Error)?.message || '请稍后重试'}</div>;
  }

  const statusChip = (s: string) => s === 'approved'
    ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400'
    : s === 'pending'
      ? 'bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400'
      : 'bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-400';

  return (
    <div className="space-y-4">
      {data?.isCreator ? (
        <div className="flex items-start gap-3 rounded-md border border-emerald-200 bg-emerald-50/60 p-3.5 dark:border-emerald-900 dark:bg-emerald-950/40">
          <BadgeCheck className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-medium text-emerald-700 dark:text-emerald-300">你已是认证创作者</p>
            <p className="text-xs text-muted-foreground">云盘与创作者中心已解锁，专有徽标已生效{app?.template_name ? `，当前认证类型：${app.template_name}` : ''}。</p>
          </div>
        </div>
      ) : null}

      {data?.certApproved && !data?.realnameApproved && !data?.isCreator ? (
        <div className="flex items-start gap-3 rounded-md border border-amber-200 bg-amber-50/60 p-3.5 dark:border-amber-900 dark:bg-amber-950/40">
          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-amber-500" />
          <div className="min-w-0 space-y-1">
            <p className="text-sm font-medium text-amber-700 dark:text-amber-300">创作者认证已通过，还差实名认证一步</p>
            <p className="text-xs text-muted-foreground">完成实名认证（姓名+身份证号）后即正式成为创作者，即可使用云盘与专有徽标。</p>
            <Link href="/settings/realname" className="inline-block text-xs font-medium text-primary hover:underline">前往实名认证 →</Link>
          </div>
        </div>
      ) : null}

      {app && app.status === 'pending' ? (
        <div className="rounded-lg bg-muted/40">
          <div className="flex items-center gap-2 px-4 py-3">
            <Clock3 className="size-4 text-amber-500" />
            <span className="text-sm font-medium">认证申请审核中</span>
            <span className={`chip ml-auto ${statusChip('pending')}`}>审核中</span>
          </div>
          <div className="space-y-1.5 px-4 py-3 text-xs">
            <p><span className="text-muted-foreground">认证类型：</span>{app.template_name || '-'}</p>
            <p className="break-words"><span className="text-muted-foreground">申请说明：</span>{app.reason || '-'}</p>
            {app.materials ? <p className="break-all whitespace-pre-line"><span className="text-muted-foreground">证明材料：</span>{app.materials}</p> : null}
            <p className="text-muted-foreground">提交时间：{formatDate(app.created_at || '')}</p>
            <p className="pt-1 text-muted-foreground">审核结果将通过站内通知告知；认证与实名均通过后解锁云盘、专有徽标与全类型投稿。</p>
          </div>
        </div>
      ) : null}

      {app && app.status === 'rejected' ? (
        <div className="rounded-md border border-rose-200 bg-rose-50/60 p-3.5 dark:border-rose-900 dark:bg-rose-950/40">
          <div className="flex items-center gap-2">
            <ShieldAlert className="size-4 shrink-0 text-rose-500" />
            <span className="text-sm font-medium text-rose-600 dark:text-rose-400">上次认证申请未通过</span>
            <span className={`chip ml-auto ${statusChip('rejected')}`}>已驳回</span>
          </div>
          <div className="mt-2 space-y-1 text-xs text-muted-foreground">
            <p className="break-words">驳回原因：{app.review_remark || '未填写审核备注'}</p>
            <p className="break-words">原申请：{app.template_name || '-'} · {app.reason || '-'}</p>
            {app.materials ? <p className="break-all whitespace-pre-line">原材料：{app.materials}</p> : null}
            <p>修改后可重新提交申请。</p>
          </div>
        </div>
      ) : null}

      {data && !data.isCreator && !data.certApproved && app?.status !== 'pending' && !canApply && (
        <p className="text-sm text-muted-foreground">{data.eligibility?.reasons.join('；') || '暂无开放的认证类型'}</p>
      )}
      {canApply ? (
        <>
          <div>
            <p className="mb-1.5 text-sm">认证类型</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {(data?.templates || []).map((t) => {
                const active = t.id === templateId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setTemplateId(t.id)}
                    className={`rounded-md border px-3 py-2.5 text-left transition-colors ${active ? 'border-primary bg-accent' : 'border-border hover:border-primary/40'}`}
                  >
                    <span className={`flex items-center gap-1.5 text-sm ${active ? 'font-medium text-primary' : ''}`}>
                      {active ? <BadgeCheck className="size-3.5 shrink-0" /> : null}{t.name}
                    </span>
                    {t.description ? <span className="mt-0.5 block text-xs text-muted-foreground">{t.description}</span> : null}
                  </button>
                );
              })}
            </div>
          </div>

          {selected?.requirement ? (
            <div className="rounded-md bg-muted/50 px-3.5 py-2.5 text-xs leading-5 text-muted-foreground">
              <span className="font-medium text-foreground/80">申请条件：</span>{selected.requirement}
            </div>
          ) : null}

          <div>
            <label htmlFor="creator-reason" className="mb-1.5 block text-sm">申请说明 <span className="text-xs text-muted-foreground">（{reason.length}/500）</span></label>
            <Textarea id="creator-reason" rows={3} maxLength={500} className="text-sm" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="请介绍你的创作方向、代表作品或相关经历，便于审核" />
          </div>

          <div>
            <label htmlFor="creator-materials" className="mb-1.5 block text-sm">
              证明材料{Number(selected?.need_materials) ? <span className="text-rose-500"> *</span> : <span className="text-xs text-muted-foreground">（选填）</span>}
            </label>
            <Textarea id="creator-materials" rows={3} maxLength={1000} className="text-sm" value={materials} onChange={(e) => setMaterials(e.target.value)} placeholder="请填写作品链接或材料说明（如站内作品地址、外部平台主页等），每行一条" />
            <p className="mt-1 text-xs text-muted-foreground">材料仅供审核，不会公开。</p>
          </div>

          <div className="flex justify-end">
            <Button size="sm" onClick={submit} disabled={submitting}>{submitting ? '提交中…' : '提交认证申请'}</Button>
          </div>
        </>
      ) : null}

      {data?.webmasterEmail && !data.isCreator && (
        <a href={`mailto:${data.webmasterEmail}`} className="inline-block text-sm text-primary-ink hover:underline">向站长邮件投稿</a>
      )}
    </div>
  );
}
