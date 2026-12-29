'use client';
import { apiFetch } from '@/lib/client';
import * as React from 'react';
import { ImagePlus, RefreshCcw, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/components/auth-provider';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { MediaImage } from '@/components/site/media-image';
import { api } from '@/lib/client';
import { isCreatorUser } from '@/lib/roles';
import { cn } from '@/lib/utils';

/* 头像选择弹窗：本地图片裁切（正方形）+ 认证创作者可从云盘选择已上传的媒体。
 * 云盘媒体上传只在「个人设置 → 云盘」里进行；云盘为创作者能力，普通用户仅显示本地裁切。 */

const VIEW = 272; // 裁切视口边长（px）
const OUTPUT = 512; // 输出头像边长（px）
const CLOUD_PAGE_SIZE = 12;

interface CloudMedia { id: number; url: string; name: string; width?: number; height?: number; size?: number }
interface CloudRes { list: CloudMedia[]; total: number }

interface CropState {
  img: HTMLImageElement;
  natW: number;
  natH: number;
  zoom: number;
  off: { x: number; y: number };
}

const clampOff = (off: { x: number; y: number }, zoom: number, natW: number, natH: number) => {
  const scale = (VIEW / Math.min(natW, natH)) * zoom;
  const maxX = Math.max(0, (natW * scale - VIEW) / 2);
  const maxY = Math.max(0, (natH * scale - VIEW) / 2);
  return { x: Math.max(-maxX, Math.min(maxX, off.x)), y: Math.max(-maxY, Math.min(maxY, off.y)) };
};

function renderCropBlob(c: CropState): Promise<Blob | null> {
  const scale = (VIEW / Math.min(c.natW, c.natH)) * c.zoom;
  const cropW = VIEW / scale;
  const cropH = VIEW / scale;
  // 视口中心对应的原图像素坐标
  const cx = c.natW / 2 - c.off.x / scale;
  const cy = c.natH / 2 - c.off.y / scale;
  const sx = Math.max(0, Math.min(c.natW - cropW, cx - cropW / 2));
  const sy = Math.max(0, Math.min(c.natH - cropH, cy - cropH / 2));
  // 渐进降采样：每一步最多缩小 2 倍再落到 512，避免单步大幅缩小跳采样造成的锯齿与断线
  let cur = document.createElement('canvas');
  let curW = cropW > OUTPUT * 2 ? Math.max(1, Math.ceil(cropW / 2)) : Math.max(1, Math.round(cropW));
  let curH = cropW > OUTPUT * 2 ? Math.max(1, Math.ceil(cropH / 2)) : Math.max(1, Math.round(cropH));
  cur.width = curW;
  cur.height = curH;
  const c0 = cur.getContext('2d');
  if (!c0) return Promise.resolve(null);
  c0.imageSmoothingEnabled = true;
  c0.imageSmoothingQuality = 'high';
  c0.drawImage(c.img, sx, sy, cropW, cropH, 0, 0, curW, curH);
  while (curW > OUTPUT * 2 && curH > OUTPUT * 2) {
    const nw = Math.ceil(curW / 2);
    const nh = Math.ceil(curH / 2);
    const next = document.createElement('canvas');
    next.width = nw;
    next.height = nh;
    const nctx = next.getContext('2d');
    if (!nctx) break;
    nctx.imageSmoothingEnabled = true;
    nctx.imageSmoothingQuality = 'high';
    nctx.drawImage(cur, 0, 0, curW, curH, 0, 0, nw, nh);
    cur = next;
    curW = nw;
    curH = nh;
  }
  const canvas = document.createElement('canvas');
  canvas.width = OUTPUT;
  canvas.height = OUTPUT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // 输出 PNG：无损保留清晰边缘，透明底图片保持透明（不再压成带白底的 JPEG）
  ctx.drawImage(cur, 0, 0, curW, curH, 0, 0, OUTPUT, OUTPUT);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
}

export function AvatarPickerDialog({
  open,
  onOpenChange,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSelect: (url: string, source?: 'qq' | 'custom' | 'default') => void;
}) {
  const { user } = useAuth();
  const isCreator = isCreatorUser(user);
  const [tab, setTab] = React.useState<'upload' | 'cloud' | 'qq'>('upload');
  const oauthQuery = useQuery({
    queryKey: ['me-oauth'],
    queryFn: () => api<{ configured: boolean; bound: boolean; qqAvatar: string | null }>('/me/oauth'),
    enabled: open,
    staleTime: 0,
  });
  const qqAvatar = oauthQuery.data?.qqAvatar || '';
  const hasQqAvatar = Boolean(qqAvatar);
  const usingQqAvatar = Boolean(qqAvatar && user?.avatar === qqAvatar);
  // —— 本地裁切 ——
  const fileInput = React.useRef<HTMLInputElement>(null);
  const drag = React.useRef<{ id: number; sx: number; sy: number; ox: number; oy: number } | null>(null);
  const objectUrl = React.useRef<string | null>(null);
  const [fileName, setFileName] = React.useState('');
  const [crop, setCrop] = React.useState<CropState | null>(null);
  const [uploading, setUploading] = React.useState(false);
  // —— 云盘（仅认证创作者） ——
  const [cloudList, setCloudList] = React.useState<CloudMedia[]>([]);
  const [cloudTotal, setCloudTotal] = React.useState(0);
  const [cloudPage, setCloudPage] = React.useState(1);
  const [cloudLoading, setCloudLoading] = React.useState(false);
  const [picked, setPicked] = React.useState<string | null>(null);

  const revokeUrl = () => {
    if (objectUrl.current) {
      URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = null;
    }
  };

  React.useEffect(() => {
    if (open) return;
    // 关闭时清理临时预览与选择状态
    revokeUrl();
    setCrop(null);
    setFileName('');
    setTab('upload');
    setPicked(null);
    setCloudList([]);
    setCloudTotal(0);
    setCloudPage(1);
    setUploading(false);
    setCloudLoading(false);
  }, [open]);

  React.useEffect(() => () => revokeUrl(), []);

  const loadCloud = async (page: number, reset = false) => {
    setCloudLoading(true);
    try {
      const data = await api<CloudRes>(`/me/media?page=${page}&pageSize=${CLOUD_PAGE_SIZE}&kind=image`);
      const list = data?.list || [];
      setCloudTotal(Number(data?.total || 0));
      setCloudPage(page);
      setCloudList((prev) => (reset ? list : [...prev, ...list.filter((it) => !prev.some((p) => p.url === it.url))]));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setCloudLoading(false);
    }
  };

  const switchTab = (k: 'upload' | 'cloud' | 'qq') => {
    if (k === tab) return;
    if (k === 'cloud' && !isCreator) return;
    if (k === 'qq' && !hasQqAvatar) return;
    setTab(k);
    if (k === 'cloud' && !cloudList.length && !cloudLoading) void loadCloud(1, true);
  };

  const onPickFile = (file: File | undefined) => {
    if (!file) return;
    if (!String(file.type).startsWith('image/')) {
      toast.error('请选择图片文件（JPG、PNG、GIF、WEBP）');
      return;
    }
    revokeUrl();
    const url = URL.createObjectURL(file);
    objectUrl.current = url;
    const img = new Image();
    img.onload = () => {
      if (!img.naturalWidth || !img.naturalHeight) {
        toast.error('图片读取失败，请更换图片');
        return;
      }
      setFileName(file.name);
      setCrop({ img, natW: img.naturalWidth, natH: img.naturalHeight, zoom: 1, off: { x: 0, y: 0 } });
    };
    img.onerror = () => toast.error('图片读取失败，请更换图片');
    img.src = url;
  };

  const setZoom = (z: number) => {
    setCrop((c) => (c ? { ...c, zoom: z, off: clampOff(c.off, z, c.natW, c.natH) } : c));
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!crop) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: crop.off.x, oy: crop.off.y };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    setCrop((c) => (c ? { ...c, off: clampOff({ x: d.ox + (e.clientX - d.sx), y: d.oy + (e.clientY - d.sy) }, c.zoom, c.natW, c.natH) } : c));
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id === e.pointerId) drag.current = null;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* 忽略 */ }
  };

  const confirmCrop = async () => {
    if (!crop || uploading) return;
    setUploading(true);
    try {
      const blob = await renderCropBlob(crop);
      if (!blob) throw new Error('裁切失败，请重试');
      const fd = new FormData();
      fd.append('file', new File([blob], 'avatar.png', { type: 'image/png' }));
      // 头像专用上传：服务端校验正方形后无损转存 PNG，不做二次有损压缩
      const res = await apiFetch('/api/me/avatar', { method: 'POST', credentials: 'include', body: fd });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.data?.url) throw new Error(json?.message || '上传失败，请重试');
      onSelect(json.data.url, 'custom');
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const useCloud = () => {
    if (!picked) return;
    onSelect(picked, 'custom');
    onOpenChange(false);
  };
  const useQq = () => {
    if (!qqAvatar) return;
    onSelect(qqAvatar, 'qq');
    onOpenChange(false);
  };
  const useDefault = () => {
    onSelect('', 'default');
    onOpenChange(false);
  };
  const tabs: ['upload' | 'cloud' | 'qq', string][] = [['upload', '本地裁切']];
  if (hasQqAvatar) tabs.push(['qq', 'QQ 头像']);
  if (isCreator) tabs.push(['cloud', '云盘媒体']);

  const scale = crop ? (VIEW / Math.min(crop.natW, crop.natH)) * crop.zoom : 1;
  const hasMore = cloudList.length < cloudTotal;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[480px] gap-0 overflow-hidden p-0" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader className="border-b border-border px-5 py-3.5 pr-10">
          <DialogTitle className="text-[15px]">更换头像</DialogTitle>
          <DialogDescription className="sr-only">本地图片裁切、切换 QQ 头像或从云盘选择已上传的媒体</DialogDescription>
        </DialogHeader>

        {tabs.length > 1 ? (
          <div className="flex items-center gap-1 border-b border-border px-5 py-2.5">
            {tabs.map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => switchTab(k)}
                className={`rounded-md px-3 py-1.5 text-[13px] transition-colors ${tab === k ? 'bg-muted font-medium text-primary-ink' : 'text-foreground/70 hover:bg-muted'}`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}

        {tab === 'qq' && hasQqAvatar ? (
          <div className="px-5 py-4">
            <div className="flex flex-col items-center gap-3 py-3">
              <img src={qqAvatar} alt="QQ 头像" className="size-28 rounded-full border border-border object-cover" />
              <div className="text-center">
                <p className="text-[13px] font-medium">QQ 头像</p>
                <p className="mt-1 text-[11px] text-muted-foreground">QQ 登录或 QQ 邮箱注册的账号默认使用 QQ 头像，可在此切换或改回默认头像</p>
              </div>
              <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                {usingQqAvatar ? (
                  <span className="inline-flex h-8 items-center rounded-md border border-border bg-muted px-3 text-xs font-medium text-foreground/80">当前正在使用 QQ 头像</span>
                ) : (
                  <Button size="sm" onClick={useQq}>使用 QQ 头像</Button>
                )}
                <Button variant="outline" size="sm" onClick={useDefault}>使用默认头像</Button>
              </div>
            </div>
          </div>
        ) : tab === 'upload' || !isCreator ? (
          <div className="px-5 py-4">
            <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/gif,image/webp" className="hidden" onChange={(e) => { onPickFile(e.target.files?.[0]); e.target.value = ''; }} />
            {!crop ? (
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                className="flex w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/40 py-12 text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
              >
                <ImagePlus className="size-8" />
                <span className="text-[13px]">点击选择本地图片</span>
                <span className="text-[11px]">支持 JPG、PNG、GIF、WEBP，选择后可拖动、缩放裁切</span>
              </button>
            ) : (
              <>
                <div className="flex justify-center">
                  <div
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={onPointerUp}
                    className="relative touch-none overflow-hidden rounded-md border border-border bg-muted"
                    style={{ width: VIEW, height: VIEW, cursor: 'grab' }}
                  >
                    <img
                      src={objectUrl.current || ''}
                      alt="头像裁切预览"
                      draggable={false}
                      className="pointer-events-none absolute left-1/2 top-1/2 max-w-none select-none"
                      style={{
                        width: crop.natW * scale,
                        height: crop.natH * scale,
                        transform: `translate(-50%, -50%) translate(${crop.off.x}px, ${crop.off.y}px)`,
                      }}
                    />
                    {/* 九宫格辅助线 + 圆形头像取景提示 */}
                    <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                      {Array.from({ length: 9 }).map((_, i) => (
                        <div key={i} className={cn(i % 3 !== 2 && 'border-r border-white/35', i < 6 && 'border-b border-white/35')} />
                      ))}
                    </div>
                    <div className="pointer-events-none absolute inset-0 rounded-full border-2 border-white/70" />
                    <div className="pointer-events-none absolute inset-0 rounded-md ring-1 ring-inset ring-black/10" />
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-2.5">
                  <span className="text-xs text-muted-foreground">缩放</span>
                  <input
                    aria-label="缩放裁切区域"
                    type="range"
                    min={1}
                    max={4}
                    step={0.01}
                    value={crop.zoom}
                    onChange={(e) => setZoom(Number(e.target.value))}
                    className="h-1.5 flex-1 cursor-pointer accent-primary"
                  />
                  <span className="w-9 text-right text-xs tabular-nums text-muted-foreground">{Math.round(crop.zoom * 100)}%</span>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Button variant="outline" size="sm" onClick={() => fileInput.current?.click()}><RefreshCcw />重新选择</Button>
                    <Button variant="ghost" size="sm" onClick={() => setCrop((c) => (c ? { ...c, zoom: 1, off: { x: 0, y: 0 } } : c))}><RotateCcw />还原</Button>
                  </div>
                  <Button size="sm" onClick={confirmCrop} disabled={uploading}>{uploading ? '上传中…' : '确认并上传'}</Button>
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">在预览图上拖动调整位置，滑动缩放；裁切结果为 512×512 正方形，GIF 裁切后为静态图。</p>
              </>
            )}
            {!isCreator ? (
              <p className="mt-3 rounded-md bg-muted/60 px-3 py-2 text-[11px] leading-5 text-muted-foreground">
                从云盘选择头像为创作者功能：在「个人设置 → 创作者认证」申请并通过后，即可使用云盘上传与选择媒体。
              </p>
            ) : null}
          </div>
        ) : (
          <div className="px-5 py-4">
            <p className="mb-3 text-xs text-muted-foreground">从云盘选择已上传的图片（如需新增媒体，请先到「个人设置 → 云盘」上传）</p>

            <div className="scroll-thin max-h-[288px] min-h-[180px] overflow-y-auto pr-1">
              {cloudLoading && !cloudList.length ? (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {Array.from({ length: 8 }).map((_, i) => <div key={i} className="aspect-square animate-pulse rounded-md bg-muted" />)}
                </div>
              ) : cloudList.length ? (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {cloudList.map((it) => (
                    <button
                      key={it.url}
                      type="button"
                      title={it.name}
                      aria-label={`选择${it.name}`}
                      aria-pressed={picked === it.url}
                      onClick={() => setPicked(it.url)}
                      className={`relative aspect-square overflow-hidden rounded-md border bg-muted/60 ${picked === it.url ? 'border-primary ring-2 ring-primary/40' : 'border-border hover:border-primary/40'}`}
                    >
                      <MediaImage src={it.url} alt={it.name} thumbSquare sizes="(max-width: 640px) 30vw, 110px" className="size-full object-cover" />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center gap-1.5 py-10 text-xs text-muted-foreground">
                  <ImagePlus className="size-7" />
                  <span>云盘里还没有图片，先到「个人设置 → 云盘」上传吧</span>
                </div>
              )}
              {hasMore ? (
                <div className="mt-3 text-center">
                  <Button variant="ghost" size="sm" onClick={() => void loadCloud(cloudPage + 1)} disabled={cloudLoading}>
                    {cloudLoading ? '加载中…' : `加载更多（已显示 ${cloudList.length} / ${cloudTotal}）`}
                  </Button>
                </div>
              ) : null}
            </div>

            <div className="mt-3 flex items-center justify-end gap-2 border-t border-border pt-3">
              <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>取消</Button>
              <Button size="sm" onClick={useCloud} disabled={!picked}>使用这张图片</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}