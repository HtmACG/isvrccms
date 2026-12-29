'use client';
import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Globe, Link2, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { api, post } from '@/lib/client';
import { LinksGridSkeleton } from '@/components/skeletons';

interface FriendLink { id: number; name: string; url: string; logo: string | null; description: string | null }

export default function LinksPage() {
  const q = useQuery({ queryKey: ['friend-links'], queryFn: () => api<FriendLink[]>('/links') });
  const [form, setForm] = React.useState({ name: '', url: '', logo: '', description: '' });
  const [saving, setSaving] = React.useState(false);
  const submit = async () => {
    if (!form.name.trim()) return toast.error('请填写站点名称');
    if (!/^https?:\/\//i.test(form.url.trim())) return toast.error('请填写合法的站点地址（http/https）');
    setSaving(true);
    try {
      await post('/links', form);
      toast.success('申请已提交，等待管理员审核');
      setForm({ name: '', url: '', logo: '', description: '' });
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  };
  return (
    <div className="page-wrap py-4">
      <div className="mb-4">
        <h1 className="flex items-center gap-2 text-lg font-bold"><Link2 className="size-4 text-primary" />友情链接</h1>
        <p className="mt-1 text-xs text-muted-foreground">与社区一起成长的站点们，欢迎交换友链</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0">
          {q.isLoading ? (
            <LinksGridSkeleton />
          ) : q.data?.length ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {q.data.map((link) => (
                <a key={link.id} href={link.url} target="_blank" rel="noopener noreferrer" className="card-surface group flex gap-3 p-4 transition-colors hover:border-primary/40">
                  {link.logo ? (
                    <img src={link.logo} alt="" loading="lazy" decoding="async" className="size-10 shrink-0 rounded-md border border-border bg-white object-contain p-1" />
                  ) : (
                    <span className="grid size-10 shrink-0 place-items-center rounded-md border border-border bg-muted text-muted-foreground"><Globe className="size-4" /></span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1 text-sm font-medium group-hover:text-primary">{link.name}<ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground group-hover:text-primary" /></p>
                    <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">{link.description || '暂无简介'}</p>
                    <p className="stat-num mt-1.5 truncate text-[10px] text-muted-foreground">{hostOf(link.url)}</p>
                  </div>
                </a>
              ))}
            </div>
          ) : (
            <div className="card-surface py-16 text-center">
              <img src="/brand/empty.png" alt="" className="mx-auto h-24 w-auto" />
              <p className="mt-2 text-xs text-muted-foreground">还没有友链，来提交第一个申请吧</p>
            </div>
          )}
        </div>
        <aside className="card-surface h-fit p-4">
          <h3 className="text-[13px] font-semibold">申请友链</h3>
          <p className="mt-1 text-[11px] leading-5 text-muted-foreground">提交后需管理员审核，通过后展示在左侧列表。请先在贵站添加本站链接。</p>
          <div className="mt-3 space-y-2.5">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="站点名称（必填）" maxLength={60} className="h-9 text-xs" />
            <Input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="站点地址 https://（必填）" maxLength={255} className="h-9 text-xs" />
            <Input value={form.logo} onChange={(e) => setForm({ ...form, logo: e.target.value })} placeholder="Logo 图片地址（选填）" maxLength={255} className="h-9 text-xs" />
            <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="一句话简介（选填）" maxLength={120} className="min-h-16 text-xs" />
            <Button className="w-full" size="sm" onClick={submit} disabled={saving}><Send className="size-3.5" />提交申请</Button>
          </div>
        </aside>
      </div>
    </div>
  );
}

function hostOf(url: string) {
  try { return new URL(url).hostname; } catch { return url; }
}