'use client';
/**
 * 消息中心表现层共享部件（重构抽取）：
 * 语音气泡播放器 / 工具条图标按钮 / 空态 / 时间分隔 / 未读左侧强调条。
 * 规格基线：紧凑工业风 —— 4px 间距网格、13/11/10 三级字号、rounded-md 上限、
 * 直角强调条代替圆角胶囊、tabular-nums 数字；不引入第三方模板。
 */
import * as React from 'react';
import { Pause, Play } from 'lucide-react';
import { cn } from '@/lib/utils';

/** 未读/选中左侧 2px 强调条（工业风直角，不用圆点胶囊堆砌） */
export const ACCENT_BAR = 'before:absolute before:left-0 before:top-0 before:h-full before:w-0.5 before:bg-primary';

/** 工具条图标按钮：32px 命中区、直角圆角 md、激活态底色 */
export function IconBtn({ label, active, disabled, onClick, children }: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={cn(
        'grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40',
        active && 'bg-muted text-primary',
      )}
    >
      {children}
    </button>
  );
}

/** 统一空态：品牌插画优先（img），否则 32px 线性图标 + 11px 说明 */
export function EmptyBlock({ icon: Icon, text, sub, img, imgClass }: { icon?: React.ElementType; text: string; sub?: string; img?: string; imgClass?: string }) {
  return (
    <div className="grid flex-1 place-items-center py-16 text-center">
      <div>
        {img ? (
          <img src={img} alt="" className={cn('mx-auto w-auto', imgClass || 'h-20')} />
        ) : Icon ? (
          <Icon className="mx-auto size-8 text-muted-foreground/40" strokeWidth={1.5} />
        ) : null}
        <p className="mt-2 text-[11px] text-muted-foreground">{text}</p>
        {sub ? <p className="mt-1 text-[10px] text-muted-foreground/70">{sub}</p> : null}
      </div>
    </div>
  );
}

/** 消息时间分隔：直角小牌 + 等宽数字 */
export function DateDivider({ label }: { label: string }) {
  return (
    <div className="my-3 text-center">
      <span className="stat-num rounded-[3px] border border-border/60 bg-card px-2 py-0.5 text-[10px] text-muted-foreground">{label}</span>
    </div>
  );
}

/** 语音气泡播放器：自绘播放/暂停 + 进度条 + 时长，替代原生 audio 控件（原生控件在各浏览器样式不一、破坏紧凑规格） */
export function VoiceBubble({ src, duration, mine }: { src: string; duration: number; mine?: boolean }) {
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const total = Number(duration) || 0;
  React.useEffect(() => () => { audioRef.current?.pause(); }, []);
  const toggle = () => {
    let el = audioRef.current;
    if (!el) {
      el = new Audio(src);
      audioRef.current = el;
      el.addEventListener('timeupdate', () => setProgress(el!.currentTime));
      el.addEventListener('ended', () => { setPlaying(false); setProgress(0); });
      el.addEventListener('pause', () => setPlaying(false));
      el.addEventListener('play', () => setPlaying(true));
    }
    if (el.paused) el.play().catch(() => setPlaying(false));
    else el.pause();
  };
  const pct = total > 0 ? Math.min(100, (progress / total) * 100) : 0;
  const shown = playing || progress > 0 ? Math.floor(progress) : total;
  return (
    <span className="flex w-48 items-center gap-2">
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? '暂停语音' : '播放语音'}
        className={cn('grid size-6 shrink-0 place-items-center rounded-full transition-colors', mine ? 'bg-white/15 hover:bg-white/25' : 'bg-primary/10 text-primary hover:bg-primary/20')}
      >
        {playing ? <Pause className="size-3" /> : <Play className="size-3 translate-x-px" />}
      </button>
      <span className={cn('relative h-1 min-w-0 flex-1 overflow-hidden rounded-full', mine ? 'bg-white/20' : 'bg-muted')}>
        <span className={cn('absolute inset-y-0 left-0 rounded-full', mine ? 'bg-white' : 'bg-primary')} style={{ width: `${pct}%` }} />
      </span>
      <span className={cn('stat-num shrink-0 text-[10px]', mine ? 'text-white/70' : 'text-muted-foreground')}>{shown}s</span>
    </span>
  );
}