'use client';
import { apiFetch } from '@/lib/client';
import * as React from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { Check, ChevronLeft, ChevronRight, Loader2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/empty-state';
import { api } from '@/lib/client';
import { cn } from '@/lib/utils';
import { MediaImage } from '@/components/site/media-image';

/* 云盘选图弹窗：先上传到云盘（media_files），再勾选插入编辑器；single 模式用于封面单选 */
const PAGE_SIZE = 24;
interface MediaItem { id: number; url: string; name: string; kind: string; size: number; width?: number; height?: number; created_at: string }
interface MediaRes { list: MediaItem[]; total: number; stats: { totalCount: number; totalSize: number; byKind: Record<string, number> } }

export function CloudDrivePicker({ open, onClose, onInsert, single = false }: { open: boolean; onClose: () => void; onInsert: (urls: string[]) => void; single?: boolean }) {
  const [page, setPage] = React.useState(1);
  const [picked, setPicked] = React.useState<string[]>([]);
  const [uploading, setUploading] = React.useState(false);
  const q = useQuery({
    queryKey: ['drive-picker', page],
    queryFn: () => api<MediaRes>(`/me/media?page=${page}&pageSize=${PAGE_SIZE}&kind=image`),
    enabled: open,
    placeholderData: keepPreviousData,
  });
  React.useEffect(() => { if (open) { setPicked([]); setPage(1); } }, [open]);
  const list = q.data?.list || [];
  const total = q.data?.total || 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const toggle = (url: string) => setPicked((p) => (single ? (p.includes(url) ? [] : [url]) : p.includes(url) ? p.filter((x) => x !== url) : [...p, url]));
  const upload = async (files: File[]) => {
    setUploading(true);
    try {
      for (const f of files) {
        const fd = new FormData(); fd.append('file', f);
        const res = await apiFetch('/api/upload', { method: 'POST', credentials: 'include', body: fd });
        const json = await res.json();
        if (!res.ok) throw new Error(json.message);
      }
      toast.success('已上传到云盘');
      setPage(1);
      await q.refetch();
    } catch (e) { toast.error((e as Error).message); }
    finally { setUploading(false); }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="flex max-h-[calc(100dvh-96px)] max-w-[640px] flex-col gap-0 overflow-hidden p-0">
        <DialogTitle className="sr-only">从云盘选择图片</DialogTitle>
        {/* 右侧预留关闭按钮位（Dialog 自带右上角 X），避免「上传到云盘」与其重合 */}
        <div className="flex items-center justify-between gap-3 border-b border-border py-3 pl-4 pr-12">
          <span className="text-sm font-semibold">{single ? '云盘封面' : '云盘图片'}</span>
          <label className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'shrink-0 cursor-pointer')}>
            {uploading ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}上传到云盘
            <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { const fs = Array.from(e.target.files || []); if (fs.length) upload(fs); e.target.value = ''; }} />
          </label>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {q.isLoading ? (
            <div className="columns-3 gap-2 sm:columns-4">{[64, 96, 80, 112, 72, 88, 104, 68, 92, 76, 100, 84].map((h, i) => <Skeleton key={i} className="mb-2 w-full break-inside-avoid rounded-md" style={{ height: h }} />)}</div>
          ) : list.length ? (
            /* 瀑布流：CSS 多列 + break-inside-avoid，图片按真实比例错落排布 */
            <div className="columns-3 gap-2 sm:columns-4">
              {list.map((f) => (
                <button key={f.id} type="button" title={f.name} onClick={() => toggle(f.url)} style={f.width && f.height ? { aspectRatio: `${f.width} / ${f.height}` } : undefined} className={`relative mb-2 block min-h-16 w-full break-inside-avoid overflow-hidden rounded-md border bg-muted transition-colors ${picked.includes(f.url) ? 'border-primary ring-1 ring-primary' : 'border-border hover:border-primary/40'}`}>
                  <MediaImage src={f.url} alt={f.name} sizes="(max-width: 640px) 30vw, 140px" iconClassName="size-5" />
                  {picked.includes(f.url) ? <span className="absolute right-1 top-1 grid size-4 place-items-center rounded-full bg-primary text-primary-foreground"><Check className="size-3" /></span> : null}
                </button>
              ))}
            </div>
          ) : (
            <EmptyState text="云盘里还没有图片，点右上角「上传到云盘」先传几张" />
          )}
        </div>
        <div className="flex items-center justify-between border-t border-border px-4 py-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-md p-1 hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent"><ChevronLeft className="size-4" /></button>
            <span>{page}/{pages}</span>
            <button disabled={page >= pages} onClick={() => setPage(page + 1)} className="rounded-md p-1 hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent"><ChevronRight className="size-4" /></button>
            <span className="ml-1">已选 {picked.length} 张</span>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>取消</Button>
            <Button size="sm" disabled={!picked.length} onClick={() => onInsert(picked)}>{single ? '设为封面' : '插入正文'}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}