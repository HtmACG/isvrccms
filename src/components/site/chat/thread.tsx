'use client';
/**
 * 迁移页消息区 —— 旧版 index.vue 模板 256–322 行 + renderMessage/renderVoice/renderQuote
 * 与「右键菜单跟随光标」逻辑同构移植。语音气泡宽度/波形高度公式与旧版逐字一致。
 */
import * as React from 'react';
import { toast } from 'sonner';
import { UserAvatar } from '@/components/user-avatar';
import { emojiSrc, isStandaloneEmoji, splitContent, timeGroupLabel, type Msg } from './shared';

const RECALL_LIMIT_MS = 2 * 60 * 1000;
const msgType = (m: Msg) => (m as any).type || m.msg_type || 'text';
const isRecalled = (m: Msg) => !!m.recalled || (m as any).status === 'recalled';

/** 全局单例播放：同一时刻只有一条语音在播（旧版 new Audio + onended 移除 playing） */
let currentStop: (() => void) | null = null;

/** 图片 / 语音统一 24 小时有效期：到达截止时间后立即切换为过期占位（与后台清理同口径） */
function useMediaExpired(deadline: number): boolean {
  const [expired, setExpired] = React.useState(() => !(deadline > Date.now()));
  React.useEffect(() => {
    const check = () => setExpired(!(deadline > Date.now()));
    check();
    const timer = setTimeout(check, Math.max(0, deadline - Date.now()));
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [deadline]);
  return expired;
}

function VoiceBubble({ message }: { message: Msg }) {
  const deadline = message.mediaExpiresAt ?? message.voiceExpiresAt ?? 0;
  const expired = useMediaExpired(deadline);
  if (expired || !message.media_url) return <span className="text-xs text-muted-foreground">语音已过期</span>;
  return <VoicePlayer src={message.media_url} duration={Number(message.duration) || 0} />;
}

function ImageBubble({ message }: { message: Msg }) {
  const deadline = message.mediaExpiresAt ?? 0;
  const expired = useMediaExpired(deadline);
  const url = String((message as any).url || message.media_url || String(message.content || '').trim());
  if (expired || !url) return <span className="text-xs text-muted-foreground">图片已过期</span>;
  return (
    <span className="msg-image-wrap">
      <img
        className="msg-image"
        src={url}
        loading="lazy"
        alt="图片"
        onClick={() => window.open(new URL(url, window.location.origin).href, '_blank')}
      />
    </span>
  );
}

function VoicePlayer({ src, duration }: { src: string; duration: number }) {
  const [playing, setPlaying] = React.useState(false);
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const d = Math.max(0, Number(duration) || 0);
  const width = Math.min(200, 56 + d * 7);
  const barsCount = Math.max(10, Math.min(24, Math.floor(width / 8)));
  const stop = React.useCallback(() => {
    audioRef.current?.pause();
    audioRef.current = null;
    setPlaying(false);
    if (currentStop === stop) currentStop = null;
  }, []);
  React.useEffect(() => () => { stop(); }, [stop]);
  const toggle = () => {
    if (playing) { stop(); return; }
    currentStop?.();
    const el = new Audio(src);
    audioRef.current = el;
    currentStop = stop;
    el.onended = stop;
    el.onerror = stop;
    el.play().then(() => setPlaying(true)).catch(() => stop());
  };
  return (
    <button type="button" className={`voice-bubble${playing ? ' playing' : ''}`} style={{ width }} onClick={toggle} aria-label={playing ? '暂停语音' : '播放语音'}>
      <svg className="vb-play" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
      <span className="vb-wave">
        {Array.from({ length: barsCount }, (_, i) => {
          const h = 3 + Math.abs(Math.sin(i * 1.3 + 0.7) * Math.cos(i * 0.6 + 0.2)) * 14;
          return <span key={i} className="vb-bar" style={{ height: `${h}px` }} />;
        })}
      </span>
      <span className="vb-time">{d}″</span>
    </button>
  );
}

function QuoteCard({ q }: { q: any }) {
  if (!q) return null;
  return (
    <div className="msg-quote">
      <span className="mq-bar" aria-hidden="true" />
      <div className="mq-body">
        <span className="mq-sender">{q.sender_name || '用户'}</span>
        <span className="mq-preview">{q.content || q.preview || ''}</span>
      </div>
    </div>
  );
}

function BubbleBody({ m, mine }: { m: Msg; mine: boolean }) {
  if (isRecalled(m)) {
    return <span className="msg-recalled">{mine ? '你撤回了一条消息' : '对方撤回了一条消息'}</span>;
  }
  const type = msgType(m);
  const quote = <QuoteCard q={(m as any).quote} />;
  if (type === 'voice') {
    return <>{quote}<VoiceBubble message={m} /></>;
  }
  if (type === 'image') {
    return <>{quote}<ImageBubble message={m} /></>;
  }
  const content = String(m.content || '');
  const solo = isStandaloneEmoji(content);
  if (solo) {
    return <>{quote}<div className="bubble-emoji-only"><img className="msg-emoji-lg" src={emojiSrc(solo.pack, solo.id)} alt={solo.id || solo.pack} loading="lazy" /></div></>;
  }
  return (
    <>{quote}
      {splitContent(content).map((seg, i) =>
        seg.type === 'emoji'
          ? <img key={i} className="msg-emoji" src={emojiSrc(seg.pack, seg.id)} alt={seg.id || seg.pack} loading="lazy" />
          : <span key={i} className="whitespace-pre-wrap">{seg.text}</span>,
      )}
    </>
  );
}

export function ChatThread(props: {
  messages: Msg[];
  earlier?: () => Promise<void>;
  paging: boolean;
  loading: boolean;
  retry?: () => void;
  onEndChange: (end: boolean) => void;
  meId: number;
  peerLabel: string;
  onAreaClick: () => void;
  onQuote: (m: Msg) => void;
  onCopy: (m: Msg) => void;
  onRecall: (m: Msg) => void;
  onDelete: (m: Msg) => void;
}) {
  const { messages, meId } = props;
  const areaRef = React.useRef<HTMLDivElement | null>(null);
  const [ctx, setCtx] = React.useState<{ m: Msg; x: number; y: number } | null>(null);

  const pinned = React.useRef(true);
  const anchor = React.useRef<{ id: number; top: number } | null>(null);
  React.useLayoutEffect(() => {
    const el = areaRef.current!;
    const report = () => {
      if (!el.clientHeight) return;
      pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight <= 12;
      props.onEndChange(pinned.current);
    };
    const resize = new ResizeObserver(() => {
      if (pinned.current) el.scrollTop = el.scrollHeight;
      report();
    });
    resize.observe(el);
    el.addEventListener('scroll', report, { passive: true });
    return () => { el.removeEventListener('scroll', report); resize.disconnect(); };
  }, [props.onEndChange]);

  // 在历史页前插时按原首条的位置补偿，即使底部同时收到新消息也不跳动。
  React.useLayoutEffect(() => {
    const el = areaRef.current!;
    const first = messages[0]?.id;
    const prev = anchor.current;
    if (prev && first && first < prev.id) {
      const old = el.querySelector('[data-msg-id="' + prev.id + '"]');
      if (old) {
        const top = old.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
        el.scrollTop += top - prev.top;
      }
    } else if (pinned.current) el.scrollTop = el.scrollHeight;
    const row = el.querySelector('.msg-row');
    anchor.current = row ? { id: first, top: row.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop } : null;
    props.onEndChange(pinned.current);
  }, [messages, props.onEndChange]);

  // 旧版全局关闭钩子：空白 mousedown / Esc / 滚动 / resize
  React.useEffect(() => {
    if (!ctx) return;
    const onDown = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest('.msg-menu-popper')) return;
      setCtx(null);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCtx(null); };
    const onScroll = () => setCtx(null);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [ctx]);

  // 连续同标签合并分组（旧版 messageGroups）
  const groups: { label: string; messages: Msg[] }[] = [];
  for (const m of messages) {
    const label = timeGroupLabel(m.created_at);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.messages.push(m);
    else groups.push({ label, messages: [m] });
  }

  const onAreaContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const row = (e.target as HTMLElement).closest('.msg-row[data-msg-id]') as HTMLElement | null;
    if (!row) { setCtx(null); return; }
    const id = Number(row.dataset.msgId);
    const m = messages.find((x) => Number(x.id) === id);
    if (m) setCtx({ m, x: e.clientX, y: e.clientY });
  };

  const canQuote = (m: Msg) => !isRecalled(m) && !!m.id;
  const canCopy = (m: Msg) => msgType(m) === 'text' && !!m.content && !isRecalled(m);
  const canRecall = (m: Msg) => Number(m.sender_id) === meId && !isRecalled(m) && Date.now() - new Date(m.created_at).getTime() < RECALL_LIMIT_MS;

  // 旧版估算尺寸 {w:164,h:180} 四向翻转
  const ctxStyle = ctx ? (() => {
    const w = 164; const h = 180;
    const left = ctx.x + w > window.innerWidth ? ctx.x - w : ctx.x;
    const top = ctx.y + h > window.innerHeight ? ctx.y - h : ctx.y;
    return { left, top };
  })() : null;

  const run = (fn: (m: Msg) => void) => { if (ctx) fn(ctx.m); setCtx(null); };

  return (
    <>
      <div
        ref={areaRef}
        className="messages-area"
        onClick={props.onAreaClick}
        onContextMenu={onAreaContextMenu}
      >
        {props.earlier && <button className="mx-auto block text-xs text-muted-foreground" disabled={props.paging} onClick={() => props.earlier?.().catch(() => toast.error('未能加载历史消息'))}>更早消息</button>}
        {groups.map((g, gi) => (
          <React.Fragment key={gi}>
            <div className="time-divider"><span>{g.label}</span></div>
            {g.messages.map((m) => {
              const mine = Number(m.sender_id) === meId;
              const media = ['image', 'voice', 'file'].includes(msgType(m));
              return (
                <div key={m.id} className="msg-row" data-msg-id={m.id}>
                  <div className={`msg-item${mine ? ' mine' : ''}${media ? ' is-media' : ''}`}>
                    <span className="msg-avatar">
                      <UserAvatar user={{ avatar: m.sender_avatar, nickname: m.sender_name }} size={32} />
                    </span>
                    <div className="msg-content">
                      <div className="msg-meta">
                        <span className="sender-name">{m.sender_name || (mine ? '我' : props.peerLabel)}</span>
                      </div>
                      <div className="bubble" data-msg-id={m.id}>
                        <BubbleBody m={m} mine={mine} />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </React.Fragment>
        ))}
        {props.loading ? (
          <div className="skeleton mx-auto my-6 h-4 w-32" aria-label="加载中" aria-busy="true" />
        ) : props.retry ? (
          <div className="chat-load-error">消息加载失败<button onClick={props.retry}>重新加载</button></div>
        ) : !messages.length ? (
          <div className="empty-state py-7">
            <img src="/brand/empty.png" alt="" />
            <p>还没有消息，说点什么吧</p>
          </div>
        ) : null}
      </div>

      {ctx && ctxStyle ? (
        <div
          className="conv-menu-popper msg-menu-popper fixed"
          style={ctxStyle}
          role="menu"
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
        >
          {canQuote(ctx.m) ? <button type="button" role="menuitem" onClick={() => run(props.onQuote)}>引用</button> : null}
          {canCopy(ctx.m) ? <button type="button" role="menuitem" onClick={() => run(props.onCopy)}>复制</button> : null}
          {canRecall(ctx.m) ? <button type="button" role="menuitem" onClick={() => run(props.onRecall)}>撤回</button> : null}
          <button
            type="button"
            role="menuitem"
            data-danger
            className={canQuote(ctx.m) || canCopy(ctx.m) || canRecall(ctx.m) ? 'is-divided' : ''}
            onClick={() => run(props.onDelete)}
          >删除</button>
        </div>
      ) : null}
    </>
  );
}