'use client';
import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { api } from '@/lib/client';
import type { Banner, Content } from '@/lib/types';
import { useIsMobile } from '@/lib/viewport';
import { cn } from '@/lib/utils';
import { MEDIA_WIDTHS, thumbSrcSet } from '@/lib/thumb';
import { MediaFailure } from '@/components/media-image';
import { BannerGridSkeleton } from '@/components/skeletons';

type Slide = { id: number; title: string; image: string; link: string };

function CarouselCell({ slides, interval, kind, className }: { slides: Slide[]; interval: number; kind: 'main' | 'side'; className?: string }) {
  const [idx, setIdx] = React.useState(0);
  const [focused, setFocused] = React.useState(false);
  const [paused, setPaused] = React.useState(false);
  const [loaded, setLoaded] = React.useState<Record<number, boolean>>({});
  const [failed, setFailed] = React.useState<Record<number, boolean>>({});
  const start = React.useRef<{ x: number; y: number } | null>(null);
  const swiped = React.useRef(false);
  React.useEffect(() => {
    if (slides.length < 2 || paused || focused) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => {
      if (!document.hidden) setIdx(i => (i + 1) % slides.length);
    }, interval);
    return () => clearInterval(t);
  }, [slides.length, interval, paused, focused]);
  if (!slides.length) return <div className={cn('rounded-lg bg-muted', className)} />;
  const selected = idx % slides.length;
  const current = slides[selected];
  const currentReady = !current || loaded[current.id] || failed[current.id];
  const bannerSizes = kind === 'main' ? '(max-width: 768px) 100vw, (max-width: 1200px) 60vw, 760px' : '(max-width: 768px) 100vw, 300px';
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
        <Link key={b.id} href={b.link || '#'} tabIndex={i === selected ? 0 : -1} aria-hidden={i !== selected} className={cn('absolute inset-0 block transition-opacity duration-500', i === selected ? 'opacity-100' : 'pointer-events-none opacity-0')}>
          {failed[b.id] ? (
            <MediaFailure className="absolute inset-0" />
          ) : (
            <img
              src={b.image}
              srcSet={bannerSrcSet}
              sizes={bannerSrcSet ? bannerSizes : undefined}
              alt={b.title || ''}
              className={cn('size-full object-cover transition-opacity duration-500', loaded[b.id] ? 'opacity-100' : 'opacity-0')}
              loading={i === 0 ? 'eager' : 'lazy'}
              onLoad={() => setLoaded((m) => ({ ...m, [b.id]: true }))}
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
export function BannerGrid({ banners, fallback, loading = false }: { banners: Banner[]; fallback: Content[]; loading?: boolean }) {
  const compact = useIsMobile();
  const toSlide = (w: Content): Slide => ({ id: -w.id, title: w.title || '', image: w.cover || w.images?.[0] || '', link: w.type === 'article' ? `/article/${w.slug || w.id}` : `/work/${w.id}` });
  const toBannerSlide = (b: Banner): Slide => ({ id: b.id, title: b.title || '', image: b.image || '', link: b.link || '#' });
  const sorted = [...banners].filter((b) => b.image).sort((a, b) => (Number(a.sort) - Number(b.sort)) || (b.id - a.id));
  const pick = (pos: string) => sorted.filter((b) => (pos === 'main' ? b.position !== 'side_top' && b.position !== 'side_bottom' : b.position === pos));
  const mains = pick('main');
  const mainRaw = mains.length ? mains : sorted;
  const mainSlides: Slide[] = mainRaw.length ? mainRaw.map(toBannerSlide) : fallback.filter((w) => w.cover || w.images?.[0]).slice(0, 3).map(toSlide);
  const sideFallback = fallback.filter((w) => w.cover || w.images?.[0]).map(toSlide);
  const topRaw = pick('side_top').slice(0, 1);
  const bottomRaw = pick('side_bottom').slice(0, 1);
  const sideTop: Slide[] = topRaw.length ? topRaw.map(toBannerSlide) : sideFallback.slice(1, 2);
  const sideBottom: Slide[] = bottomRaw.length ? bottomRaw.map(toBannerSlide) : sideFallback.slice(2, 3);
  // 手机只渲染一个轮播，保留配置的侧位，去掉与主位重复的回退图。
  if (compact) {
    for (const slide of [...sideTop, ...sideBottom]) {
      if (!mainSlides.some(s => s.link === slide.link && s.image === slide.image)) mainSlides.push(slide);
    }
  }
  if (!mainSlides.length && !sideTop.length && !sideBottom.length) return loading ? <BannerGridSkeleton /> : null;
  return (
    <section className="banner-grid animate-rise grid grid-cols-1 gap-3 min-[861px]:grid-cols-[1fr_280px] min-[861px]:gap-4 min-[993px]:grid-cols-[1fr_320px]">
      <CarouselCell slides={mainSlides} interval={5000} kind="main" className="h-[152px] min-[769px]:h-[320px]" />
      {!compact && (sideTop.length > 0 || sideBottom.length > 0) && <div className="flex flex-row gap-3 min-[861px]:flex-col min-[861px]:gap-4">
        {sideTop.length > 0 && <CarouselCell slides={sideTop} interval={6000} kind="side" className="h-[152px] flex-1" />}
        {sideBottom.length > 0 && <CarouselCell slides={sideBottom} interval={6000} kind="side" className="h-[152px] flex-1" />}
      </div>}
    </section>
  );
}

/** 按页面取各自运营位：home 论坛 / explore 图文 / articles 文章 */
export function PageBanners({ page, fallback, loading = false }: { page: string; fallback: Content[]; loading?: boolean }) {
  const q = useQuery({ queryKey: ['banners', page], queryFn: () => api<Banner[]>(`/banners?page=${page}`), staleTime: 60_000 });
  return <BannerGrid banners={q.data || []} fallback={fallback} loading={loading || q.isLoading} />;
}