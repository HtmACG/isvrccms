'use client';
import { apiFetch } from '@/lib/client';
import * as React from 'react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/auth-provider';
import { EmptyState } from '@/components/empty-state';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/client';
import { MediaImage } from '@/components/site/media-image';
import { ImageViewer } from '@/components/image-viewer';
import { VideoPlayer } from '@/components/video-player';
import { cn, formatDate } from '@/lib/utils';

/* 云盘：仅认证创作者可用；仅图片与视频（上传入库与列表同口径）；查看一律走站点媒体查看器（图片灯箱 / 站点播放器） */
const PAGE_SIZE = 12;
const CLOUD_UPLOAD_MAX = 3 * 1024 * 1024;
const TABS = [
  { key: 'all', label: '全部' },
  { key: 'image', label: '图片' },
  { key: 'video', label: '视频' },
] as const;
type Kind = typeof TABS[number]['key'];

interface MediaItem { id: number; url: string; name: string; kind: string; size: number; width?: number; height?: number; created_at: string }
interface MediaRes { list: MediaItem[]; total: number; stats: { totalCount: number; totalSize: number; byKind: Record<string, number> } }

const formatBytes = (n: unknown) => {
  const v = Number(n) || 0;
  if (v < 1024) return `${v} B`;
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB`;
  if (v < 1024 * 1024 * 1024) return `${(v / 1024 / 1024).toFixed(1)} MB`;
  return `${(v / 1024 / 1024 / 1024).toFixed(2)} GB`;
};

export function CloudDrivePanel() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const uploadInput = React.useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(false);
  const [kind, setKind] = React.useState<Kind>('all');
  const [page, setPage] = React.useState(1);
  const [delTarget, setDelTarget] = React.useState<MediaItem | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [viewerIdx, setViewerIdx] = React.useState<number | null>(null);
  const [videoTarget, setVideoTarget] = React.useState<MediaItem | null>(null);
  const q = useQuery({
    queryKey: ['my-media', kind, page],
    queryFn: () => api<MediaRes>(`/me/media?page=${page}&pageSize=${PAGE_SIZE}&kind=${kind}`),
    enabled: Boolean(user),
    placeholderData: keepPreviousData,
  });
  const stats = q.data?.stats;
  const list = q.data?.list || [];
  const total = q.data?.total || 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const gallery = list.filter((f) => f.kind === 'image').map((f) => f.url);
  const openMedia = (f: MediaItem) => {
    if (f.kind === 'video') setVideoTarget(f);
    else setViewerIdx(Math.max(0, gallery.indexOf(f.url)));
  };

  const switchKind = (k: Kind) => { if (k === kind) return; setKind(k); setPage(1); };
  // 云盘自定义媒体上传：仅图片、单个 ≤ 3MB（头像选择器不再提供上传入口，统一在这里上传）
  const upload = async (file: File | undefined) => {
    if (!file || uploading) return;
    if (!String(file.type).startsWith('image/')) { toast.error('云盘仅支持上传图片媒体（JPG、PNG、GIF、WEBP）'); return; }
    if (file.size > CLOUD_UPLOAD_MAX) { toast.error('云盘上传的媒体不能超过 3MB'); return; }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiFetch('/api/me/media', { method: 'POST', credentials: 'include', body: fd });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.data?.url) throw new Error(json?.message || '上传失败，请重试');
      toast.success('已上传到云盘');
      // 上传的是图片：若当前筛选在「视频」则切回「全部」，并回到第一页展示最新上传
      if (kind === 'video') setKind('all');
      if (page !== 1) setPage(1);
      await qc.invalidateQueries({ queryKey: ['my-media'] });
    } catch (e) { toast.error((e as Error).message); }
    finally { setUploading(false); }
  };
  const remove = async () => {
    if (!delTarget) return;
    setDeleting(true);
    try {
      await api('/me/media', { method: 'DELETE', body: { url: delTarget.url } });
      toast.success('已删除');
      // 删掉当前页最后一条时回退一页，避免停在空页
      if (list.length === 1 && page > 1) setPage(page - 1);
      else await q.refetch();
      setDelTarget(null);
    } catch (e) { toast.error((e as Error).message); }
    finally { setDeleting(false); }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {TABS.map((t) => (
            <button key={t.key} onClick={() => switchKind(t.key)} className={`rounded-md px-2.5 py-1 text-xs transition-colors ${kind === t.key ? 'bg-accent font-medium text-primary' : 'text-foreground/70 hover:bg-muted'}`}>
              {t.label}
              {t.key !== 'all' && stats?.byKind[t.key] ? <em className="ml-1 not-italic text-[10px] text-muted-foreground">{stats.byKind[t.key]}</em> : null}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2.5">
          <span className="text-xs text-muted-foreground">共 {stats?.totalCount ?? 0} 个媒体 · 占用 {formatBytes(stats?.totalSize)}</span>
          <input ref={uploadInput} type="file" accept="image/jpeg,image/png,image/gif,image/webp" className="hidden" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
          <Button variant="outline" size="sm" onClick={() => uploadInput.current?.click()} disabled={uploading}>
            <Upload />{uploading ? '上传中…' : '上传媒体'}
          </Button>
        </div>
      </div>

      {q.isLoading ? (
        <div className="columns-2 gap-2.5 sm:columns-3 lg:columns-4">{[120, 168, 140, 192, 128, 156, 176, 132].map((h, i) => <Skeleton key={i} className="mb-2.5 w-full break-inside-avoid rounded-md" style={{ height: h }} />)}</div>
      ) : list.length ? (
        /* 瀑布流：CSS 多列 + break-inside-avoid；图片按真实比例错落排布，视频/音频/文件保持规整卡片 */
        <div className="columns-2 gap-2.5 sm:columns-3 lg:columns-4">
          {list.map((f) => (
            <div key={f.id} className="mb-2.5 break-inside-avoid overflow-hidden rounded-md border border-border bg-card">
              <button type="button" title="使用站点媒体查看器查看" onClick={() => openMedia(f)} style={f.kind === 'image' && f.width && f.height ? { aspectRatio: `${f.width} / ${f.height}` } : undefined} className={cn('relative block w-full bg-muted', f.kind === 'image' ? 'min-h-20' : 'aspect-video')}>
                {f.kind === 'video' ? (
                  <>
                    <video src={f.url} preload="metadata" muted className="size-full object-cover" />
                    <span className="absolute bottom-1 left-1 rounded bg-black/50 px-1 py-0.5 text-[10px] text-white">视频</span>
                  </>
                ) : (
                  <MediaImage src={f.url} alt={f.name} sizes="(max-width: 640px) 45vw, (max-width: 1024px) 30vw, 190px" />
                )}
              </button>
              <div className="px-2 py-1.5">
                <div className="flex items-center gap-1">
                  <p className="min-w-0 flex-1 truncate text-xs" title={f.name}>{f.name}</p>
                  <button type="button" title="删除" aria-label={`删除${f.name}`} onClick={() => setDelTarget(f)} className="shrink-0 p-0.5 text-muted-foreground transition-colors hover:text-destructive"><Trash2 className="size-3.5" /></button>
                </div>
                <p className="mt-0.5 text-[10px] text-muted-foreground">{formatBytes(f.size)} · {formatDate(f.created_at)}</p>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState text="还没有上传过文件。点击右上角「上传媒体」可上传图片（单个不超过 3MB）；发帖、发图文或发视频时上传的图片与视频也会出现在这里。" />
      )}

      {total > PAGE_SIZE ? (
        <div className="flex items-center justify-center gap-3 text-xs text-muted-foreground">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="flex items-center gap-0.5 rounded-md px-2 py-1 hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent"><ChevronLeft className="size-3.5" />上一页</button>
          <span>{page}/{pages}</span>
          <button disabled={page >= pages} onClick={() => setPage(page + 1)} className="flex items-center gap-0.5 rounded-md px-2 py-1 hover:bg-muted disabled:opacity-40 disabled:hover:bg-transparent">下一页<ChevronRight className="size-3.5" /></button>
        </div>
      ) : null}

      {viewerIdx != null && gallery.length ? (
        <ImageViewer images={gallery} index={viewerIdx} onIndexChange={setViewerIdx} onClose={() => setViewerIdx(null)} />
      ) : null}

      <Dialog open={Boolean(videoTarget)} onOpenChange={(v) => !v && setVideoTarget(null)}>
        <DialogContent className="max-w-3xl gap-0 overflow-hidden p-0">
          <DialogHeader className="border-b border-border px-4 py-2.5 pr-10">
            <DialogTitle className="truncate text-[13px]">{videoTarget?.name || '视频'}</DialogTitle>
            <DialogDescription className="sr-only">使用站点播放器查看视频</DialogDescription>
          </DialogHeader>
          {videoTarget ? <VideoPlayer src={videoTarget.url} className="aspect-video w-full bg-black" /> : null}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(delTarget)} onOpenChange={(v) => !v && setDelTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>删除文件</DialogTitle>
            <DialogDescription>确定删除「{delTarget?.name || '该文件'}」吗？删除后引用该文件的内容可能无法显示。</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDelTarget(null)}>取消</Button>
            <Button variant="destructive" onClick={remove} disabled={deleting}>{deleting ? '删除中…' : '删除'}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}