'use client';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Maximize, X, ZoomIn, ZoomOut } from 'lucide-react';
import { cn } from '@/lib/utils';
import { MediaImage } from '@/components/media-image';

/** 是否为桌面视口 */
export function useDesktopViewport(query = '(min-width: 769px)') {
  const [match, setMatch] = React.useState(false);
  React.useEffect(() => {
    const mq = window.matchMedia(query);
    const sync = () => setMatch(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, [query]);
  return match;
}

/**
 * 图片灯箱：桌面端点击图片后以弹窗形式查看（与旧版一致）。
 * 支持左右切换、键盘 ← → / Esc、点击遮罩关闭；
 * 缩放：双指捏合 / 滚轮 / +- 按钮 / 双击切换，放大后拖拽平移，0 键或「适应屏幕」复位。
 */
export function ImageViewer({
  images,
  index,
  onIndexChange,
  onClose,
}: {
  images: string[];
  index: number;
  onIndexChange: (i: number) => void;
  onClose: () => void;
}) {
  const [mounted, setMounted] = React.useState(false);
  const closeRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => setMounted(true), []);
  // 打开时把焦点移到关闭按钮，关闭后还给原元素，键盘用户不会丢焦点
  React.useEffect(() => {
    if (!mounted) return;
    const previous = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => closeRef.current?.focus(), 20);
    return () => { window.clearTimeout(timer); previous?.focus?.(); };
  }, [mounted]);
  const safeIndex = Math.max(0, Math.min(index, images.length - 1));
  const src = images[safeIndex];
  const prev = React.useCallback(() => onIndexChange((safeIndex - 1 + images.length) % images.length), [safeIndex, images.length, onIndexChange]);
  const next = React.useCallback(() => onIndexChange((safeIndex + 1) % images.length), [safeIndex, images.length, onIndexChange]);
  const swipe = React.useRef<{ x: number; y: number } | null>(null);
  const [scale, setScale] = React.useState(1);
  const [offset, setOffset] = React.useState({ x: 0, y: 0 });
  const [dragging, setDragging] = React.useState(false);
  const scaleRef = React.useRef(1); scaleRef.current = scale;
  const offsetRef = React.useRef(offset); offsetRef.current = offset;
  const dragRef = React.useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const stageRef = React.useRef<HTMLDivElement>(null);
  const pinch = React.useRef<{ distance: number; scale: number; x: number; y: number } | null>(null);
  const touchEnd = React.useRef(0);
  const lastTap = React.useRef<{ time: number; x: number; y: number } | null>(null);
  const moveTo = React.useCallback((x: number, y: number, zoom: number) => {
    const stage = stageRef.current;
    const image = stage?.querySelector('img');
    if (!stage || !image) return;
    const dx = Math.max(0, (image.clientWidth * zoom - stage.clientWidth) / 2);
    const dy = Math.max(0, (image.clientHeight * zoom - stage.clientHeight) / 2);
    setOffset({ x: Math.max(-dx, Math.min(dx, x)), y: Math.max(-dy, Math.min(dy, y)) });
  }, []);
  const zoomTo = React.useCallback((s: number) => {
    const zoom = Math.max(0.5, Math.min(8, s));
    setScale(zoom);
    moveTo(offsetRef.current.x, offsetRef.current.y, zoom);
  }, [moveTo]);
  React.useEffect(() => {
    lastTap.current = null;
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, [safeIndex]);
  React.useEffect(() => {
    const el = stageRef.current; if (!el) return;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); zoomTo(scaleRef.current * (e.deltaY < 0 ? 1.15 : 1 / 1.15)); };
    const onTouchMove = (e: TouchEvent) => {
      const a = e.touches[0], b = e.touches[1];
      const start = pinch.current;
      if (start && b) {
        const ratio = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / start.distance;
        const zoom = Math.max(1, Math.min(8, start.scale * ratio));
        const rect = el.getBoundingClientRect();
        // 将双指中点对应的画面位置保持在指下。
        setScale(zoom);
        moveTo((a.clientX + b.clientX - rect.width) / 2 - rect.left - start.x * zoom,
          (a.clientY + b.clientY - rect.height) / 2 - rect.top - start.y * zoom, zoom);
        return;
      }
      const d = dragRef.current;
      if (!b && d) moveTo(d.ox + a.clientX - d.x, d.oy + a.clientY - d.y, scaleRef.current);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => { el.removeEventListener('wheel', onWheel); el.removeEventListener('touchmove', onTouchMove); };
  }, [zoomTo, mounted, moveTo]);
  const startPan = (x: number, y: number) => {
    if (scaleRef.current <= 1) return;
    dragRef.current = { x, y, ox: offsetRef.current.x, oy: offsetRef.current.y };
    setDragging(true);
  };
  React.useEffect(() => {
    if (!dragging) return;
    const move = (e: MouseEvent) => { const d = dragRef.current; if (!d) return; moveTo(d.ox + e.clientX - d.x, d.oy + e.clientY - d.y, scaleRef.current); };
    const up = () => { dragRef.current = null; setDragging(false); };
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
    return () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
  }, [dragging, moveTo]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
      else if (e.key === 'ArrowLeft' && images.length > 1) { e.preventDefault(); prev(); }
      else if (e.key === 'ArrowRight' && images.length > 1) { e.preventDefault(); next(); }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomTo(scaleRef.current * 1.25); }
      else if (e.key === '-') { e.preventDefault(); zoomTo(scaleRef.current / 1.25); }
      else if (e.key === '0') { e.preventDefault(); zoomTo(1); }
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prevOverflow; };
  }, [onClose, prev, next, images.length, zoomTo]);

  if (!mounted || !src) return null;
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="图片预览"
      /* Radix 模态对话框打开时 body 为 pointer-events:none；灯箱直挂 body 需显式恢复，否则在设置抽屉等弹窗内打开时整层不可点 */
      style={{ pointerEvents: 'auto', backgroundColor: 'rgba(0, 0, 0, 0.92)' }}
      className="fixed inset-0 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] z-[400] flex flex-col bg-black/90 [backdrop-filter:blur(8px)] [-webkit-backdrop-filter:blur(8px)]"
      onClick={onClose}
    >
      <div className="flex box-content h-12 shrink-0 items-center gap-3 px-4 max-md:gap-1 max-md:px-2 pt-[env(safe-area-inset-top)] text-white/80">
        <span className="stat-num shrink-0 text-xs">{safeIndex + 1} / {images.length}</span>
        <span className="truncate text-xs text-white/50 max-md:hidden">点击遮罩或按 Esc 关闭</span>
        <span className="ml-auto flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <button onClick={() => zoomTo(scale / 1.25)} aria-label="缩小" title="缩小" className="grid size-8 place-items-center rounded-full bg-white/10 transition-colors hover:bg-white/20 hover:text-white max-md:size-11"><ZoomOut className="size-4" /></button>
          <span className="stat-num w-12 text-center text-xs">{Math.round(scale * 100)}%</span>
          <button onClick={() => zoomTo(scale * 1.25)} aria-label="放大" title="放大" className="grid size-8 place-items-center rounded-full bg-white/10 transition-colors hover:bg-white/20 hover:text-white max-md:size-11"><ZoomIn className="size-4" /></button>
          <button onClick={() => zoomTo(1)} aria-label="适应屏幕" title="适应屏幕（0）" className="grid size-8 place-items-center rounded-full bg-white/10 transition-colors hover:bg-white/20 hover:text-white max-md:size-11"><Maximize className="size-4" /></button>
        </span>
        <button ref={closeRef} onClick={(e) => { e.stopPropagation(); onClose(); }} aria-label="关闭预览" className="grid size-8 place-items-center rounded-full bg-white/10 transition-colors hover:bg-white/20 hover:text-white max-md:size-11">
          <X className="size-4" />
        </button>
      </div>
      <div
        ref={stageRef}
        className={cn('relative min-h-0 flex-1 overflow-hidden', scale > 1 && (dragging ? 'cursor-grabbing' : 'cursor-grab'))}
        style={{ touchAction: 'none' }}
        onMouseDown={(e) => { if (scale > 1) { e.preventDefault(); startPan(e.clientX, e.clientY); } }}
        onTouchStart={(e) => {
          const a = e.touches[0], b = e.touches[1];
          const { clientX: x, clientY: y } = a;
          if (b) {
            const rect = e.currentTarget.getBoundingClientRect();
            pinch.current = {
              distance: Math.max(1, Math.hypot(x - b.clientX, y - b.clientY)), scale,
              x: ((x + b.clientX - rect.width) / 2 - rect.left - offset.x) / scale,
              y: ((y + b.clientY - rect.height) / 2 - rect.top - offset.y) / scale,
            };
            lastTap.current = swipe.current = dragRef.current = null;
            setDragging(true);
            return;
          }
          swipe.current = { x, y };
          if (scale > 1) startPan(x, y);
        }}
        onTouchCancel={() => { lastTap.current = pinch.current = swipe.current = dragRef.current = null; setDragging(false); }}
        onTouchEnd={(e) => {
          touchEnd.current = Date.now();
          const origin = swipe.current;
          pinch.current = swipe.current = dragRef.current = null;
          setDragging(false);
          if (!origin) return;
          const dx = e.changedTouches[0].clientX - origin.x;
          const dy = e.changedTouches[0].clientY - origin.y;
          const tap = lastTap.current;
          lastTap.current = null;
          if (Math.hypot(dx, dy) < 10 && e.target instanceof HTMLImageElement) {
            if (tap && Date.now() - tap.time < 300 && Math.hypot(tap.x - origin.x, tap.y - origin.y) < 24) {
              zoomTo(scale > 1 ? 1 : 2.5);
            } else lastTap.current = { ...origin, time: Date.now() };
          }
          if (scale > 1 || images.length < 2 || origin.x < 20 || origin.x > innerWidth - 20) return;
          if (Math.abs(dx) > Math.max(40, Math.abs(dy) * 1.5)) (dx < 0 ? next : prev)();
        }}
      >
        <div
          className="absolute inset-0 flex items-center justify-center p-4"
          style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${scale})`, transition: dragging ? 'none' : 'transform 0.15s ease-out' }}
        >
          <MediaImage
            src={src}
            alt=""
            dark
            noThumb
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => { e.stopPropagation(); if (Date.now() - touchEnd.current > 500) zoomTo(scaleRef.current > 1 ? 1 : 2.5); }}
            className={cn('max-h-full max-w-full select-none rounded-md object-contain shadow-2xl', scale === 1 && 'cursor-zoom-in')}
            draggable={false}
          />
        </div>
        {images.length > 1 ? (
          <button onClick={(e) => { e.stopPropagation(); prev(); }} aria-label="上一张" className="absolute left-3 top-1/2 z-10 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/25">
            <ChevronLeft className="size-5" />
          </button>
        ) : null}
        {images.length > 1 ? (
          <button onClick={(e) => { e.stopPropagation(); next(); }} aria-label="下一张" className="absolute right-3 top-1/2 z-10 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/25">
            <ChevronRight className="size-5" />
          </button>
        ) : null}
      </div>
      {images.length > 1 ? (
        <div className="flex shrink-0 justify-center-safe gap-1.5 overflow-x-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
          {images.map((item, i) => (
            <button
              key={`${item}-${i}`}
              onClick={() => onIndexChange(i)}
              aria-label={`查看第 ${i + 1} 张`}
              className={cn('h-12 w-12 shrink-0 overflow-hidden rounded-sm border-2 transition-opacity', i === safeIndex ? 'border-white' : 'border-transparent opacity-50 hover:opacity-90')}
            >
              <MediaImage src={item} alt="" compact dark sizes="48px" className="size-full object-contain" />
            </button>
          ))}
        </div>
      ) : null}
    </div>,
    document.body,
  );
}
