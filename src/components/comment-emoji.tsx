'use client';
import * as React from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { BILI_EMOJIS, BILI_MAP } from '@/lib/bili-emojis';

export const STICKERS = [
  { key: 'zan', name: '点赞' },
  { key: 'ok', name: 'OK' },
  { key: 'haha', name: '哈哈' },
  { key: 'yiwen', name: '疑问' },
  { key: 'jiayou', name: '加油' },
  { key: 'ku', name: '委屈' },
  { key: 'shy', name: '害羞' },
  { key: 'angry', name: '生气' },
  { key: 'wow', name: '惊讶' },
  { key: 'wuyu', name: '无语' },
  { key: 'heart', name: '比心' },
  { key: 'melon', name: '吃瓜' },
] as const;

export function stickerSrc(key: string) { return `/brand/small/stickers/${key}.webp`; }
export function biliSrc(file: string) { return `/emoji/${file}`; }

// [sticker:key] 看板娘表情 · [at:fur_id:昵称] @成员 · [name] 迁移的哔哩哔哩表情
const TOKEN_RE = /\[sticker:([a-z]+)\]|\[at:(\d+):([^[\]\n]{1,50})\]|\[([^[\]\n]{1,16})\]/g;

/** Render comment text with mascot stickers, @member links and migrated bilibili faces.
    文字在顶部，看板娘表情包单独成行置于文字下方（参考 B 站评论样式）
    opts.plainMention：@成员渲染为纯文本（用于整行已是链接的最近评论小工具，避免嵌套 <a>）
    opts.inlineSticker：看板娘表情按行内小图渲染（用于两行摘录，避免大图撑破行 clamp） */
export function renderCommentContent(text: string, size: 'md' | 'sm' = 'md', opts?: { plainMention?: boolean; inlineSticker?: boolean }) {
  const nodes: React.ReactNode[] = [];
  const stickers: React.ReactNode[] = [];
  let last = 0;
  let i = 0;
  let m: RegExpExecArray | null;
  TOKEN_RE.lastIndex = 0;
  while ((m = TOKEN_RE.exec(text))) {
    if (m.index > last) nodes.push(text.slice(last, m.index));
    if (m[1]) {
      const key = m[1];
      if (STICKERS.some((s) => s.key === key)) {
        if (opts?.inlineSticker) {
          nodes.push(<img key={`s${i++}`} src={stickerSrc(key)} alt={`表情 ${key}`} className={cn('inline-block align-middle object-contain', size === 'md' ? 'mx-px h-6 w-6' : 'mx-px h-5 w-5')} />);
        } else {
          stickers.push(<img key={`s${i++}`} src={stickerSrc(key)} alt={`表情 ${key}`} className={cn('object-contain', size === 'md' ? 'h-16 w-16' : 'h-12 w-12')} />);
        }
      } else {
        nodes.push(m[0]);
      }
    } else if (m[2]) {
      if (opts?.plainMention) {
        nodes.push(`@${m[3]}`);
      } else {
        nodes.push(
          <Link key={`a${i++}`} href={`/furid/${m[2]}`} className="mx-px font-medium text-primary hover:underline" title={`查看 ${m[3]} 的主页`}>
            @{m[3]}
          </Link>,
        );
      }
    } else {
      const file = BILI_MAP.get(m[4]);
      if (file) {
        nodes.push(<img key={`b${i++}`} src={biliSrc(file)} alt={m[4]} title={m[4]} className={cn('inline-block align-middle', size === 'md' ? 'mx-px h-6 w-6' : 'mx-px h-5 w-5')} />);
      } else {
        nodes.push(m[0]);
      }
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return (
    <>
      {nodes}
      {stickers.length ? <span className="mt-1.5 flex flex-wrap items-end gap-1.5">{stickers}</span> : null}
    </>
  );
}

export function EmojiPicker({ onPick, onClose, place = 'up' }: { onPick: (text: string) => void; onClose: () => void; place?: 'up' | 'down' }) {
  const [tab, setTab] = React.useState<'bili' | 'sticker'>('bili');
  const ref = React.useRef<HTMLDivElement>(null);
  const [closing, setClosing] = React.useState(false);
  const requestClose = React.useCallback(() => { setClosing(true); window.setTimeout(onClose, 150); }, [onClose]);
  React.useEffect(() => {
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) requestClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') requestClose(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [requestClose]);
  return (
    <div ref={ref} role="dialog" aria-label="表情面板" data-state={closing ? 'closed' : 'open'} className={cn('pop-anim absolute left-0 z-20 w-[320px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-border bg-card shadow-pop', place === 'up' ? 'bottom-full mb-2' : 'top-full mt-2')}>
      <div className="flex items-center justify-between px-3 pb-2 pt-2.5">
        <div className="inline-flex rounded-full bg-muted p-0.5">
          {([['bili', '哔哩哔哩'], ['sticker', '看板娘']] as const).map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} className={cn('rounded-full px-3 py-1 text-[11px] transition-colors', tab === k ? 'bg-card font-medium text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
              {label}
            </button>
          ))}
        </div>
        <span className="text-[9px] text-muted-foreground/70">{tab === 'bili' ? `${BILI_EMOJIS.length} 个表情` : `${STICKERS.length} 个表情`}</span>
      </div>
      {tab === 'bili' ? (
        <div className="no-scrollbar grid max-h-[264px] grid-cols-7 gap-1 overflow-y-auto border-t border-border/60 p-2.5">
          {BILI_EMOJIS.map((e) => (
            <button key={e.file} onClick={() => onPick(`[${e.name}]`)} title={e.name} className="grid place-items-center rounded-lg p-1.5 transition-colors hover:bg-accent active:scale-95">
              <img src={biliSrc(e.file)} alt={e.name} loading="lazy" className="size-8 object-contain" />
            </button>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-1.5 border-t border-border/60 p-2.5">
          {STICKERS.map((s) => (
            <button key={s.key} onClick={() => onPick(`[sticker:${s.key}]`)} title={s.name} className="rounded-lg border border-transparent p-2 transition-colors hover:border-primary/30 hover:bg-accent active:scale-95">
              <img src={stickerSrc(s.key)} alt={s.name} className="mx-auto h-16 w-16 object-contain" />
              <span className="mt-1 block text-center text-[10px] text-muted-foreground">{s.name}</span>
            </button>
          ))}
        </div>
      )}
      <div className="border-t border-border/60 bg-muted/40 px-3 py-1.5 text-[10px] text-muted-foreground">点击表情即可插入评论</div>
    </div>
  );
}