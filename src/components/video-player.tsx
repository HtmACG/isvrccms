'use client';

import * as React from 'react';
import { Loader2, Maximize, Minimize, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { cn } from '@/lib/utils';
import { previewFrame, trackSeek, playFromStart } from '@/lib/video-frame';

function fmt(s: number) {
  if (!Number.isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  return `${m}:${ss.toString().padStart(2, '0')}`;
}

/** 站点统一视频播放器：webview 内联播放 + 触摸控制条 + 全屏回退（原生全屏不可用时伪全屏） */
export function VideoPlayer({ src, poster, className }: { src: string; poster?: string; className?: string }) {
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const hideTimer = React.useRef<number | undefined>(undefined);
  const [started, setStarted] = React.useState(false);
  const [playing, setPlaying] = React.useState(false);
  const [ended, setEnded] = React.useState(false);
  const [current, setCurrent] = React.useState(0);
  const [duration, setDuration] = React.useState(0);
  const [muted, setMuted] = React.useState(false);
  const [buffering, setBuffering] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [barVisible, setBarVisible] = React.useState(true);
  const [realFs, setRealFs] = React.useState(false);
  const [pseudoFs, setPseudoFs] = React.useState(false);
  const fs = realFs || pseudoFs;

  const wake = React.useCallback(() => {
    setBarVisible(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setBarVisible(false), 2800);
  }, []);

  React.useEffect(() => {
    if (!playing) { window.clearTimeout(hideTimer.current); setBarVisible(true); return; }
    wake();
    return () => window.clearTimeout(hideTimer.current);
  }, [playing, wake]);

  React.useEffect(() => {
    const onChange = () => setRealFs(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  React.useEffect(() => {
    if (!pseudoFs) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPseudoFs(false); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [pseudoFs]);

  const play = () => {
    const v = videoRef.current;
    if (!v) return;
    setFailed(false);
    void v.play().catch(() => setFailed(true));
  };
  const toggle = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) play(); else v.pause();
    wake();
  };
  const seek = (t: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.dataset.user = '1';
    v.currentTime = t;
    setCurrent(t);
    setStarted(true);
    setEnded(false);
    wake();
  };
  const toggleFs = async () => {
    const w = wrapRef.current, v = videoRef.current;
    if (fs) {
      if (document.fullscreenElement) { try { await document.exitFullscreen(); } catch { /* noop */ } }
      setPseudoFs(false);
      return;
    }
    // 移动端/webview 原生全屏不可靠（劫持、静默退出）：直接伪全屏保留自研控制条；桌面走原生全屏
    const mobile = window.matchMedia('(max-width: 767px)').matches || (navigator.maxTouchPoints || 0) > 0;
    let native = false;
    if (!mobile && w?.requestFullscreen) {
      try {
        const p = w.requestFullscreen();
        p.catch(() => { /* 已由竞争超时兜底 */ });
        await Promise.race([
          p,
          new Promise((_, rej) => window.setTimeout(() => rej(new Error('fs-timeout')), 700)),
        ]);
        native = Boolean(document.fullscreenElement);
      } catch { native = false; }
    }
    if (native) return;
    const ios = (v as unknown as { webkitEnterFullscreen?: () => void })?.webkitEnterFullscreen;
    if (ios) { try { ios.call(v); return; } catch { /* fall through */ } }
    setPseudoFs(true);
  };
  const retry = () => {
    const v = videoRef.current;
    if (!v) return;
    setFailed(false);
    v.load();
    play();
  };

  const shown = started ? current : 0;
  const btn = 'grid shrink-0 place-items-center rounded-md text-white/90 transition-colors hover:bg-white/15 hover:text-white size-9 max-md:size-10';

  return (
    <div
      ref={wrapRef}
      onPointerMove={wake}
      onTouchStart={wake}
      className={cn(
        'group/player relative overflow-hidden bg-black',
        className,
        fs ? 'fixed inset-0 z-[410] m-0 aspect-auto max-h-none rounded-none' : 'rounded-md',
      )}
    >
      <video
        ref={videoRef}
        src={src}
        poster={poster}
        preload="metadata"
        playsInline
        webkit-playsinline="true"
        x5-playsinline="true"
        x5-video-player-type="h5-page"
        x5-video-player-fullscreen="true"
        onLoadedMetadata={(e) => { previewFrame(e); setDuration(e.currentTarget.duration || 0); }}
        onSeeking={trackSeek}
        onPlay={(e) => { playFromStart(e); setStarted(true); setPlaying(true); setEnded(false); }}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setEnded(true); }}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
        onWaiting={() => setBuffering(true)}
        onPlaying={() => setBuffering(false)}
        onCanPlay={() => setBuffering(false)}
        onError={() => { setBuffering(false); setFailed(true); }}
        onClick={() => { if (!started) play(); else wake(); }}
        className="absolute inset-0 size-full object-contain"
      />

      {/* 中央状态：失败重试 / 缓冲 / 播放暂停大按钮 */}
      <div className="pointer-events-none absolute inset-0 grid place-items-center">
        {failed ? (
          <div className="pointer-events-auto flex flex-col items-center gap-2 rounded-lg bg-black/60 px-4 py-3 text-white">
            <p className="text-xs">视频加载失败</p>
            <button onClick={retry} className="rounded-md bg-white/15 px-3 py-1.5 text-xs hover:bg-white/25">重试</button>
          </div>
        ) : buffering && started ? (
          <Loader2 className="size-8 animate-spin text-white/80" />
        ) : !playing ? (
          <button
            onClick={(e) => { e.stopPropagation(); play(); }}
            aria-label={ended ? '重新播放' : '播放'}
            className="pointer-events-auto grid size-14 place-items-center rounded-full bg-black/45 text-white backdrop-blur-sm transition-transform hover:scale-105 hover:bg-black/60 max-md:size-16"
          >
            {ended ? <RotateCcw className="size-6" /> : <Play className="size-7 translate-x-0.5 fill-current" />}
          </button>
        ) : null}
      </div>

      {/* 控制条 */}
      <div
        className={cn(
          'absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-2 pt-6 transition-opacity duration-200 max-md:px-1.5',
          fs && 'pb-[max(0.5rem,env(safe-area-inset-bottom))]',
          !fs && 'pb-1.5',
          barVisible || !playing ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      >
        <div className="flex items-center gap-1 max-md:gap-0.5">
          <button onClick={toggle} aria-label={playing ? '暂停' : '播放'} className={btn}>
            {playing ? <Pause className="size-4.5 fill-current" /> : <Play className="size-4.5 translate-x-px fill-current" />}
          </button>
          <span className="stat-num shrink-0 px-1 text-[11px] text-white/85 max-md:text-[10px]">{fmt(shown)} / {fmt(duration)}</span>
          <div className="min-w-0 flex-1 py-2.5" onTouchStart={(e) => e.stopPropagation()}>
            <input
              type="range"
              min={0}
              max={duration || 0}
              step={0.1}
              value={shown}
              onChange={(e) => seek(Number(e.target.value))}
              aria-label="播放进度"
              className="w-full cursor-pointer accent-primary"
            />
          </div>
          <button onClick={() => { const v = videoRef.current; if (!v) return; v.muted = !v.muted; setMuted(v.muted); wake(); }} aria-label={muted ? '取消静音' : '静音'} className={cn(btn, 'max-md:hidden')}>
            {muted ? <VolumeX className="size-4.5" /> : <Volume2 className="size-4.5" />}
          </button>
          <button onClick={() => void toggleFs()} aria-label={fs ? '退出全屏' : '全屏'} className={btn}>
            {fs ? <Minimize className="size-4.5" /> : <Maximize className="size-4.5" />}
          </button>
        </div>
      </div>
    </div>
  );
}