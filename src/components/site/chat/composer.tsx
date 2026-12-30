'use client';
/**
 * 迁移页输入区 —— 旧版 index.vue 模板 327–458 行 + 录音引擎（MediaRecorder，
 * mime 优先级 / 200ms 计时 / 60s 上限自动停）与表情面板（4 分包）同构移植。
 * 对外暴露 ref：closePanels / cancelVoice / areaClick。
 */
import * as React from 'react';
import { Image as ImageIcon, Mic, Quote, Send, Smile, X } from 'lucide-react';
import { toast } from 'sonner';
import { EMOJI_PACKS, VOICE_MAX_SECONDS, emojiSrc, type Msg } from './shared';

export interface ComposerHandle {
  closePanels: () => void;
  cancelVoice: () => void;
  areaClick: () => void;
}

const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];

export const ChatComposer = React.forwardRef<ComposerHandle, {
  temp: boolean;
  hasConv: boolean;
  pending: boolean;
  text: string;
  onText: (text: string) => void;
  quoteDraft: Msg | null;
  onClearQuote: () => void;
  onSendText: (text: string) => Promise<void> | void;
  onSendImages: (files: File[]) => void;
  onSendVoice: (blob: Blob, duration: number) => Promise<void>;
  uploading: boolean;
}>(function ChatComposer(props, ref) {
  const {text, onText: setText} = props;
  const composing = React.useRef(false);
  const [showEmoji, setShowEmoji] = React.useState(false);
  const [showVoice, setShowVoice] = React.useState(false);
  const [pack, setPack] = React.useState(EMOJI_PACKS[0].key);
  const [recording, setRecording] = React.useState(false);
  const [duration, setDuration] = React.useState(0);
  const [voiceError, setVoiceError] = React.useState('');
  const [sendingVoice, setSendingVoice] = React.useState(false);

  const wrapRef = React.useRef<HTMLDivElement | null>(null);
  const fileRef = React.useRef<HTMLInputElement | null>(null);
  const taRef = React.useRef<HTMLTextAreaElement | null>(null);
  const recorderRef = React.useRef<MediaRecorder | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const chunksRef = React.useRef<Blob[]>([]);
  const timerRef = React.useRef<any>(null);
  const startTsRef = React.useRef(0);
  const finalDurRef = React.useRef(0);
  const blobRef = React.useRef<Blob | null>(null);
  const stopResolveRef = React.useRef<(() => void) | null>(null);
  const stateRef = React.useRef({ showEmoji, showVoice, recording, duration });
  stateRef.current = { showEmoji, showVoice, recording, duration };

  const stopStream = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };
  const stopRecording = React.useCallback((): Promise<void> => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    finalDurRef.current = Math.round((Date.now() - startTsRef.current) / 1000);
    const rec = recorderRef.current;
    recorderRef.current = null;
    if (rec && rec.state !== 'inactive') {
      return new Promise<void>((resolve) => {
        stopResolveRef.current = resolve;
        try { rec.stop(); } catch { resolve(); }
        stopStream();
      });
    }
    stopStream();
    return Promise.resolve();
  }, []);
  const cancelVoice = React.useCallback(() => {
    void stopRecording();
    setRecording(false);
    setShowVoice(false);
    setDuration(0);
    setVoiceError('');
    chunksRef.current = [];
    blobRef.current = null;
  }, [stopRecording]);
  const closePanels = React.useCallback(() => { setShowEmoji(false); setShowVoice(false); }, []);

  React.useImperativeHandle(ref, () => ({
    closePanels,
    cancelVoice,
    areaClick: () => {
      const s = stateRef.current;
      if (s.showVoice && (s.recording || s.duration > 0)) { cancelVoice(); return; }
      if (s.showVoice || s.showEmoji) closePanels();
    },
  }), [cancelVoice, closePanels]);

  React.useEffect(() => () => { void stopRecording(); }, [stopRecording]);

  // 旧版 handleGlobalClick：面板外点击收起（录音中不打断）
  React.useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const s = stateRef.current;
      if (!s.showEmoji && !s.showVoice) return;
      if (wrapRef.current?.contains(e.target as Node)) return;
      if (s.showVoice && s.recording) return;
      closePanels();
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [closePanels]);

  const blockTempMedia = () => {
    if (!props.temp) return false;
    toast.warning('临时对话仅支持文字消息');
    return true;
  };
  const toggleEmoji = () => {
    if (blockTempMedia()) return;
    setShowEmoji((v) => {
      const next = !v;
      if (next) setShowVoice(false);
      return next;
    });
  };
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) || '';
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recorderRef.current = rec;
      chunksRef.current = [];
      blobRef.current = null;
      rec.ondataavailable = (e) => { if (e.data.size) chunksRef.current.push(e.data); };
      rec.onstop = () => {
        blobRef.current = new Blob(chunksRef.current, { type: rec.mimeType || mime || 'audio/webm' });
        stopResolveRef.current?.();
        stopResolveRef.current = null;
      };
      rec.start();
      startTsRef.current = Date.now();
      setRecording(true);
      setDuration(0);
      setVoiceError('');
      timerRef.current = setInterval(() => {
        const d = Math.round((Date.now() - startTsRef.current) / 1000);
        setDuration(d);
        if (d >= VOICE_MAX_SECONDS) {
          void stopRecording();
          setRecording(false);
        }
      }, 200);
    } catch (e: any) {
      setRecording(false);
      setShowVoice(false);
      setVoiceError('');
      toast.error('无法访问麦克风：' + (e?.message || '请检查浏览器权限设置'));
    }
  };
  const toggleVoice = async () => {
    if (blockTempMedia()) return;
    if (showVoice) { cancelVoice(); return; }
    if (!props.hasConv) { toast.warning('请先选择联系人'); return; }
    if (!navigator.mediaDevices?.getUserMedia) { toast.error('当前浏览器不支持录音'); return; }
    setShowEmoji(false);
    setShowVoice(true);
    await startRecording();
  };
  const sendVoice = async () => {
    if (sendingVoice) return;
    if (!props.hasConv) { cancelVoice(); return; }
    if (recording) await stopRecording();
    setRecording(false);
    const dur = finalDurRef.current || duration;
    const blob = blobRef.current;
    if (dur < 1 || !blob || !chunksRef.current.length) {
      toast.warning('录音时间太短，请重试');
      cancelVoice();
      return;
    }
    setSendingVoice(true);
    try {
      await props.onSendVoice(blob, dur);
    } finally {
      setSendingVoice(false);
      cancelVoice();
    }
  };
  const onOverlayClick = () => {
    if (showVoice) cancelVoice();
    else setShowEmoji(false);
  };
  const insertEmoji = (id: string) => setText(text + `#EMOJI:${pack}/${id}#`);
  const send = () => {
    if (!text.trim() || !props.hasConv || props.pending || composing.current) return;
    void props.onSendText(text);
  };
  React.useLayoutEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(120, Math.max(44, el.scrollHeight + 2)) + 'px';
  }, [text]);
  const currentPack = EMOJI_PACKS.find((p) => p.key === pack) || EMOJI_PACKS[0];
  const lockTitle = props.temp ? '临时对话仅支持文字消息' : '';

  return (
    <>
      {showEmoji || showVoice ? <div className="chat-overlay" onClick={onOverlayClick} /> : null}
      <div className="input-wrap" ref={wrapRef}>
        {showEmoji ? (
          <div className="emoji-panel">
            <div className="ep-tabs" role="tablist">
              {EMOJI_PACKS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  role="tab"
                  aria-selected={pack === p.key}
                  className={`ep-tab${pack === p.key ? ' active' : ''}`}
                  title={p.name}
                  onClick={() => setPack(p.key)}
                >
                  <img src={emojiSrc(p.key, p.items[0].id)} alt={p.name} />
                </button>
              ))}
              <span className="ep-tab-tip">{currentPack.name}</span>
            </div>
            <div className="ep-grid">
              {currentPack.items.map((em) => (
                <button key={em.id} type="button" className="ep-cell" title={em.name} onClick={() => insertEmoji(em.id)}>
                  <img src={emojiSrc(pack, em.id)} alt={em.name} loading="lazy" />
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {showVoice ? (
          <div className="voice-panel">
            <div className="voice-record-area">
              <div className="voice-wave">
                {Array.from({ length: 20 }, (_, i) => (
                  <span key={i} className="wave-bar" style={{ animationDelay: `${(i + 1) * 0.05}s` }} />
                ))}
              </div>
              {recording ? (
                <p className="voice-tip">
                  正在录音... {duration}s
                  {duration >= VOICE_MAX_SECONDS ? <small>（已达上限，请点击发送）</small> : null}
                </p>
              ) : (
                <p className="voice-tip voice-ready">
                  {duration > 0 ? `录音完成，共 ${duration}s，可点击发送` : voiceError || '录音已停止'}
                </p>
              )}
              <div className="voice-actions">
                <button type="button" className="voice-btn cancel" onClick={cancelVoice} disabled={sendingVoice}>
                  <X /> 取消
                </button>
                <button type="button" className="voice-btn send" onClick={sendVoice} disabled={sendingVoice}>
                  <Send /> {sendingVoice ? '上传中...' : '发送'}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        <div className="input-container">
          {props.quoteDraft ? (
            <div className="quote-draft">
              <Quote className="qd-icon" />
              <div className="qd-body">
                <span className="qd-name">引用 {props.quoteDraft.sender_name}</span>
                <span className="qd-text">{props.quoteDraft.content}</span>
              </div>
              <button type="button" className="qd-close" title="取消引用" aria-label="取消引用" onClick={props.onClearQuote}>
                <X />
              </button>
            </div>
          ) : null}
          <textarea
            ref={taRef}
            rows={1}
            value={text}
            placeholder="输入消息..."
            onChange={e => setText(e.target.value)}
            onCompositionStart={() => { composing.current = true; }}
            onCompositionEnd={() => { composing.current = false; }}
            onKeyDown={(e) => {
              if (composing.current || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
              if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); if (!e.repeat) send(); }
              if (e.key === 'Escape') closePanels();
            }}
          />
          <div className="input-toolbar">
            <div className="toolbar-left">
              <button
                type="button"
                className={`tool-btn${props.uploading ? ' busy' : ''}${props.temp ? ' is-locked' : ''}`}
                title={lockTitle || '发送图片'}
                aria-label="发送图片"
                onClick={() => { if (props.hasConv && !blockTempMedia() && !props.uploading) fileRef.current?.click(); }}
              >
                <ImageIcon />
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  if (files.length) props.onSendImages(files);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className={`tool-btn${showEmoji ? ' active' : ''}${props.temp ? ' is-locked' : ''}`}
                title={lockTitle || '表情'}
                aria-label="表情"
                onClick={toggleEmoji}
              >
                <Smile />
              </button>
              <button
                type="button"
                className={`tool-btn${showVoice ? ' active' : ''}${props.temp ? ' is-locked' : ''}`}
                title={lockTitle || '语音消息'}
                aria-label="语音消息"
                onClick={() => void toggleVoice()}
              >
                <Mic />
              </button>
            </div>
            <button type="button" className="send-btn bg-primary text-primary-foreground" onClick={send} disabled={!props.hasConv || props.pending || !text.trim()}>发送</button>
          </div>
        </div>
      </div>
    </>
  );
});