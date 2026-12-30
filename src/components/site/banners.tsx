'use client';
import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { api } from '@/lib/client';
import type { Banner, Content } from '@/lib/types';
import { useSite } from '@/components/site-provider';
import { useIsMobile } from '@/lib/viewport';
import { cn } from '@/lib/utils';
import { MEDIA_WIDTHS, thumbSrcSet } from '@/lib/thumb';
import { MediaFailure } from '@/components/media-image';
import { BannerGridSkeleton } from '@/components/skeletons';

type Slide = { id: number; title: string; image: string; link: string };

function CarouselCell({ slides, interval, kind, wide, className }: { slides: Slide[]; wide?: boolean; interval: number; kind: 'main' | 'side'; className?: string }) {
  const [idx, setIdx] = React.useState(0);
  const [shown, setShown] = React.useState(0);
  const [focused, setFocused] = React.useState(false);
  const [paused, setPaused] = React.useState(false);
  const [loaded, setLoaded] = React.useState<Record<number, boolean>>({});
  const [failed, setFailed] = React.useState<Record<number, boolean>>({});
  const start = React.useRef<{ x: number; y: number } | null>(null);
  const swiped = React.useRef(false);
  React.useEffect(() => {
    if (slides.length < 2 || paused || focused || shown !== idx) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => {
      if (!document.hidden) setIdx(i => (i + 1) % slides.length);
    }, interval);
    return () => clearInterval(t);
  }, [slides.length, interval, paused, focused, shown, idx]);
  const target = slides[idx % slides.length];
  // 保留上一张完整的图及其链接，直到目标图可显示。
  React.useEffect(() => {
    if (target && (loaded[target.id] || failed[target.id])) setShown(idx);
  }, [target, idx, loaded, failed]);
  if (!slides.length) return <div className={cn('rounded-lg bg-muted', className)} />;
  const selected = idx % slides.length;
  const visible = shown % slides.length;
  const current = slides[visible];
  const currentReady = !current || loaded[current.id] || failed[current.id];
  // 单图占满内容列；三图按主副栏 2:1 分配。
  const bannerSizes = kind === 'side'
    ? '(max-width: 1023px) 33vw, 380px'
    : wide ? '(max-width: 1200px) 100vw, 1160px'
    : '(max-width: 767px) 100vw, (max-width: 1200px) 66vw, 760px';
  return (
    <div
      className={cn('group relative overflow-hidden rounded-lg bg-muted', !currentReady && 'skeleton', className)}
      style={{ touchAction: 'pan-y pinch-zoom' }}
      onFocus={() => setFocused(true)}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={(e) => {
        const { clientX: x, clientY: y } = e.touches[0];
        start.current = e.touches.length === 1 && x > 20 && x < window.innerWidth - 20 ? { x, y } : null;
        swiped.current = false;
        setPaused(true);
      }}
      onTouchCancel={() => { start.current = null; setPaused(false); }}
      onTouchEnd={(e) => {
        const origin = start.current;
        start.current = null;
        setPaused(false);
        if (!origin || e.touches.length) return;
        const dx = e.changedTouches[0].clientX - origin.x;
        const dy = e.changedTouches[0].clientY - origin.y;
        swiped.current = Math.hypot(dx, dy) > 10;
        if (slides.length > 1 && Math.abs(dx) > Math.max(40, Math.abs(dy) * 1.5)) {
          setIdx((selected + (dx < 0 ? 1 : -1) + slides.length) % slides.length);
        }
      }}
      onClickCapture={(e) => { if (swiped.current) { e.preventDefault(); e.stopPropagation(); swiped.current = false; } }}
    >
      {slides.map((b, i) => {
        const bannerSrcSet = thumbSrcSet(b.image, MEDIA_WIDTHS);
        return (
        <Link key={b.id} href={b.link || '#'} tabIndex={i === visible ? 0 : -1} aria-hidden={i !== visible} className={cn('absolute inset-0 block transition-opacity duration-500', i === visible ? 'opacity-100' : 'pointer-events-none opacity-0')}>
          {failed[b.id] ? (
            <MediaFailure className="absolute inset-0" />
          ) : (i === selected || i === visible || loaded[b.id]) && (
            <img
              // SSR images can finish before React attaches the load listener.
              ref={node => {
                if (!node?.complete || loaded[b.id]) return;
                if (node.naturalWidth) setLoaded(m => m[b.id] ? m : { ...m, [b.id]: true });
                else setFailed(m => m[b.id] ? m : { ...m, [b.id]: true });
              }}
              src={b.image}
              srcSet={bannerSrcSet}
              sizes={bannerSrcSet ? bannerSizes : undefined}
              alt={b.title || ''}
              className={cn('size-full object-cover transition-opacity duration-500', loaded[b.id] ? 'opacity-100' : 'opacity-0')}
              loading={i === selected ? 'eager' : 'lazy'}
              fetchPriority={kind === 'main' && i === selected ? 'high' : 'auto'}
              onLoad={() => setLoaded(m => m[b.id] ? m : { ...m, [b.id]: true })}
              onError={() => setFailed((m) => ({ ...m, [b.id]: true }))}
            />
          )}
          {b.title ? (
            <>
              <span className={cn('pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent', kind === 'main' ? 'h-20' : 'h-12')} />
              {kind === 'main' ? (
                <span className="absolute bottom-4 left-4 max-w-[85%] truncate text-base font-semibold text-white md:text-lg">{b.title}</span>
              ) : (
                <span className="absolute bottom-3 left-3 max-w-[85%] truncate text-xs font-semibold text-white md:text-sm">{b.title}</span>
              )}
            </>
          ) : null}
        </Link>
        );
      })}
      {slides.length > 1 ? (
        <>
          <button aria-label="上一张" onClick={() => setIdx((selected - 1 + slides.length) % slides.length)} className="absolute left-2 top-1/2 hidden size-7 -translate-y-1/2 place-items-center rounded-full bg-black/30 text-white opacity-0 transition-opacity hover:bg-black/50 group-hover:opacity-100 md:grid"><ChevronLeft className="size-4" /></button>
          <button aria-label="下一张" onClick={() => setIdx((idx + 1) % slides.length)} className="absolute right-2 top-1/2 hidden size-7 -translate-y-1/2 place-items-center rounded-full bg-black/30 text-white opacity-0 transition-opacity hover:bg-black/50 group-hover:opacity-100 md:grid"><ChevronRight className="size-4" /></button>
        </>
      ) : null}
      {slides.length > 1 && <div className="banner-dots absolute inset-x-0 bottom-0 flex justify-center gap-1">
        {slides.map((b, i) => (
          <button key={b.id} aria-pressed={i === selected} aria-label={`切换到第${i + 1}张`} onClick={() => setIdx(i)} className={cn('flex h-8 min-w-8 items-end justify-center px-1.5', kind === 'main' ? 'pb-1.5' : 'pb-1')}>
            <span className={cn('rounded-full transition-all', kind === 'main' ? 'h-[3px] w-5' : 'size-1.5', i === selected ? 'bg-white' : 'bg-white/50 hover:bg-white/80')} />
          </button>
        ))}
      </div>}
    </div>
  );
}

/** 旧版三宫格轮播：左大轮播 + 右上/右下小图，各页独立内容 */
export function BannerGrid({ banners, fallback, loading = false, page = 'home' }: { page?: string; banners: Banner[]; fallback: Content[]; loading?: boolean }) {
  const mobile = useIsMobile();
  const compact = useSite()?.bannerLayouts?.[page] === 'single' || mobile;
  const toSlide = (w: Content): Slide => ({ id: -w.id, title: w.title || '', image: w.cover || w.images?.[0] || '', link: w.type === 'article' ? `/article/${w.slug || w.id}` : `/work/${w.id}` });
  const toBannerSlide = (b: Banner): Slide => ({ id: b.id, title: b.title || '', image: b.image || '', link: b.link || '#' });
  const sorted = [...banners].filter((b) => b.image).sort((a, b) => (Number(a.sort) - Number(b.sort)) || (b.id - a.id));
  const covers = fallback.filter(w => w.cover || w.images?.[0]).map(toSlide);
  // 单图与手机端合并所有广告位；三图保留指定位置，缺图时优先用不同的投稿补位。
  const mainSlides: Slide[] = [];
  const sideTop: Slide[] = [];
  const sideBottom: Slide[] = [];
  for (const banner of sorted) {
    const target = compact ? mainSlides : banner.position === 'side_top' ? sideTop
      : banner.position === 'side_bottom' ? sideBottom : mainSlides;
    if (!target.some(s => s.image === banner.image && s.link === banner.link)) target.push(toBannerSlide(banner));
  }
  const used = new Set(sorted.map(b => b.image));
  const spare = covers.filter(s => {
    if (used.has(s.image)) return false;
    used.add(s.image);
    return true;
  });
  if (!mainSlides.length) mainSlides.push(...spare.splice(0, compact ? 3 : 1));
  if (!compact) {
    // 没有回退素材时，仍能把三张主位图直接排成一大两小。
    if (!mainSlides.length) mainSlides.push(...(sideTop.length ? sideTop : sideBottom).splice(0,1));
    for (const slot of [sideTop, sideBottom]) {
      if (slot.length) continue;
      if (spare.length) slot.push(...spare.splice(0,1));
      else if (mainSlides.length > 1) slot.push(...mainSlides.splice(1,1));
    }
    if (!sideTop.length || !sideBottom.length) mainSlides.push(...sideTop.splice(0), ...sideBottom.splice(0));
    if (!sorted.length) mainSlides.push(...spare.slice(0,2));
  }
  if (!mainSlides.length) return loading ? <BannerGridSkeleton /> : null;
  return (
    <section className="banner-grid animate-rise grid grid-cols-1 gap-3 min-[861px]:grid-cols-[1fr_280px] min-[861px]:gap-4 min-[993px]:grid-cols-[1fr_320px]">
      <CarouselCell slides={mainSlides} interval={5000} kind="main" wide={!sideTop.length && !sideBottom.length} className="h-[152px] min-[769px]:h-[320px]" />
      {!compact && (sideTop.length > 0 || sideBottom.length > 0) && <div className="flex flex-row gap-3 min-[861px]:flex-col min-[861px]:gap-4">
        {sideTop.length > 0 && <CarouselCell slides={sideTop} interval={6000} kind="side" className="h-[152px] flex-1" />}
        {sideBottom.length > 0 && <CarouselCell slides={sideBottom} interval={6000} kind="side" className="h-[152px] flex-1" />}
      </div>}
    </section>
  );
}

/** 按页面取各自运营位：home 论坛 / explore 图文 / articles 文章 */
export function PageBanners({ page, fallback, loading = false }: { page: string; fallback: Content[]; loading?: boolean }) {
  const q = usePageBanners(page);
  return <BannerGrid page={page} banners={q.data || []} fallback={fallback} loading={loading || q.isLoading} />;
}

export function usePageBanners(page: string, enabled = true) {
  return useQuery({
    queryKey: ['banners', page], enabled, staleTime: 60_000,
    queryFn: ({ signal }) => api<Banner[]>(`/banners?page=${page}`, { signal }),
  });
}
