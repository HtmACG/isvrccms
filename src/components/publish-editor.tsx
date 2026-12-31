'use client';
import DOMPurify from 'dompurify';
import { apiFetch } from '@/lib/client';
import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlignCenter, AlignLeft, AlignRight, ArrowLeft, Baseline, Bold, Code2, HardDrive, Heading1, Heading2, Heading3, Highlighter, ImagePlus, Italic, Link2, List, ListOrdered, Loader2, MapPin, Minus, MonitorPlay, Pilcrow, Plus, Quote, Redo2, RemoveFormatting, Strikethrough, Table2, Underline, Undo2, Upload, Video as VideoIcon, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/auth-provider';
import { useSite } from '@/components/site-provider';
import { Button } from '@/components/ui/button';
import { SelectField } from '@/components/ui/select';
import { Input, Textarea } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown';
import { CloudDrivePicker } from '@/components/site/cloud-drive-picker';
import { EDITOR_LANGS, LANG_LABELS } from '@/lib/highlight-langs';
import { isCreatorAccount } from '@/lib/roles';
import { useQueryClient } from '@tanstack/react-query';
import { api, patch, post } from '@/lib/client';
import type { Content } from '@/lib/types';
import { manuscriptTags } from '@/lib/publication';
import { cn } from '@/lib/utils';
import { MEDIA_WIDTHS, thumbSrcSet } from '@/lib/thumb';

/** 编辑器内的缩略图：站内上传的图片按显示尺寸走缩略图接口，避免大图直接缩到 100px 左右产生锯齿 */
const thumbAttrs = (src: string, sizes: string) => {
  const set = thumbSrcSet(src, MEDIA_WIDTHS, { square: true });
  return { srcSet: set, sizes: set ? sizes : undefined };
};

type UploadTarget = 'image' | 'cover' | 'video';
type Kind = 'post' | 'video' | 'article' | 'work';

function isVideoAddress(value: string) {
  if (!/^(https?:\/\/|\/(?!\/))/i.test(value)) return false;
  try { return !!new URL(value, window.location.origin).hostname; }
  catch { return false; }
}

export function PublishEditor({ kind }: { kind: Kind }) {
  return <React.Suspense><EditorEntry kind={kind} /></React.Suspense>;
}

function EditorEntry({ kind }: { kind: Kind }) {
  const { user, loading } = useAuth();
  const params = useSearchParams();
  const router = useRouter();
  React.useEffect(() => {
    if (!loading && !user) router.replace('/login?next=' + encodeURIComponent(location.pathname + location.search));
  }, [loading, user, router]);
  if (!user) return <div aria-busy="true" className="page-wrap py-4"><div className="skeleton h-64" /></div>;
  const id = params.get('id');
  const board = params.get('board');
  return <EditorForm key={JSON.stringify([user.id, kind, id, board])} kind={kind} id={id} board={board} />;
}

function EditorForm({ kind, id: sourceId, board }: { kind: Kind; id: string | null; board: string | null }) {
  const { user, loading } = useAuth();
  const creator = isCreatorAccount(user);
  const site = useSite();
  const maxImages = site?.upload?.imageMaxCount ?? 9;
  const router = useRouter();
  const [type, setType] = React.useState<Kind>(kind);
  const client = useQueryClient();
  const [original, setOriginal] = React.useState<Content | null>(null);
  const canDraft = !original || ['draft','rejected'].includes(original.status);
  const [editId, setEditId] = React.useState<number | null>(null);
  const [title, setTitle] = React.useState('');
  const [content, setContent] = React.useState('');
  const [summary, setSummary] = React.useState('');
  const [images, setImages] = React.useState<string[]>([]);
  const [cover, setCover] = React.useState('');
  const [videoUrl, setVideoUrl] = React.useState('');
  const [categoryId, setCategoryId] = React.useState('');
  const [boardId, setBoardId] = React.useState('');
  const [boards, setBoards] = React.useState<{ id: number; name: string; slug: string; icon?: string }[]>([]);
  const [tags, setTags] = React.useState('');
  const [location, setLocation] = React.useState('');
  const [allowComment, setAllowComment] = React.useState(true);
  const [visibility, setVisibility] = React.useState('public');
  const [declaration, setDeclaration] = React.useState('');
  const [scheduledAt, setScheduledAt] = React.useState('');
  const videoInput = React.useRef<HTMLInputElement>(null);
  const tagsInput = React.useRef<HTMLTextAreaElement>(null);
  const [fieldError, setFieldError] = React.useState<{ field: 'tags' | 'video'; message: string } | null>(null);
  function invalid(field: 'tags' | 'video', message: string) {
    setFieldError({ field, message });
    const input = field === 'video' ? videoInput.current : tagsInput.current;
    input?.focus({ preventScroll: true });
    input?.scrollIntoView({ block: 'center' });
    return false;
  }
  const [saving, setSaving] = React.useState(false);
  const [transfer, setTransfer] = React.useState<{ target: UploadTarget; message: string; failed?: boolean } | null>(null);
  const uploading = !!transfer && !transfer.failed;
  const uploadMessage = (target: UploadTarget) => transfer?.target === target && (
    <p role={transfer.failed ? 'alert' : 'status'} className={cn('mt-2 text-xs wrap-anywhere', transfer.failed ? 'text-destructive' : 'text-muted-foreground')}>
      {transfer.message}
    </p>
  );
  const writeLock = React.useRef(false);
  const [biliOpen, setBiliOpen] = React.useState(false);
  const [biliInput, setBiliInput] = React.useState('');
  const [driveOpen, setDriveOpen] = React.useState(false);
  const [coverDriveOpen, setCoverDriveOpen] = React.useState(false);
  /* ---------- 离开守卫：有未保存改动时，站内跳转弹窗询问「存草稿 / 不保存退出」，关闭标签页走浏览器原生提醒 ---------- */
  const fields = { type, title, content, summary, images, cover, videoUrl, categoryId, boardId, tags, location, allowComment, visibility, declaration, scheduledAt };
  const snapshot = JSON.stringify(fields);
  const [baseline, setBaseline] = React.useState('');
  const [loadError, setLoadError] = React.useState('');
  const [editLoaded, setEditLoaded] = React.useState(false);
  const dirty = baseline !== '' && snapshot !== baseline;
  const dirtyRef = React.useRef(false);
  dirtyRef.current = dirty;
  const bypassRef = React.useRef(false);
  const pendingHref = React.useRef('');
  const [leaveOpen, setLeaveOpen] = React.useState(false);
  // 新建：以空表单为基线；编辑：等内容回填后再取基线，避免把「加载」本身当成改动
  React.useEffect(() => { setBaseline(snapshot); }, []);
  React.useEffect(() => { if (editLoaded) setBaseline(snapshot); }, [editLoaded]);
  React.useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (bypassRef.current || !dirtyRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    const onClick = (e: MouseEvent) => {
      if (bypassRef.current || !dirtyRef.current || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      e.preventDefault();
      e.stopPropagation();
      pendingHref.current = url.pathname + url.search + url.hash;
      setLeaveOpen(true);
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => { window.removeEventListener('beforeunload', onBeforeUnload); document.removeEventListener('click', onClick, true); };
  }, []);
  const savedRange = React.useRef<Range | null>(null);
  const editorRef = React.useRef<HTMLDivElement>(null);
  // 只在本标签页保存未提交的编辑，按用户、入口、稿件版本隔离。
  const [draftKey, setDraftKey] = React.useState('');
  const [recovery, setRecovery] = React.useState<typeof fields | null>(null);
  const restoreButton = React.useRef<HTMLButtonElement>(null);
  const [localSaved, setLocalSaved] = React.useState(false);
  React.useEffect(() => {
    if (!user || (sourceId && !editLoaded)) return;
    const key = JSON.stringify([user.id, kind, board, editId, original?.revision]);
    const storageKey = 'isvrc-editor:' + key;
    try {
      const data = sessionStorage.getItem(storageKey);
      if (data) {
        const draft = JSON.parse(data);
        if (draft && Object.keys(fields).every(k => typeof draft[k] === typeof fields[k as keyof typeof fields]) &&
            Array.isArray(draft.images) && draft.images.every((url: unknown) => typeof url === 'string') &&
            (draft.type === kind || (kind === 'post' && draft.type === 'video'))) setRecovery(draft);
        else sessionStorage.removeItem(storageKey);
      }
      setDraftKey(storageKey);
    } catch { setDraftKey(''); }
  }, [user?.id, kind, editLoaded, editId, original?.revision]);

  function clearDraft() {
    try { if (draftKey) sessionStorage.removeItem(draftKey); } catch { /* 存储不可用时仍可手动存稿 */ }
    setLocalSaved(false);
  }
  React.useEffect(() => {
    if (!draftKey || recovery || !baseline || !user || bypassRef.current) return;
    if (!dirty) { clearDraft(); return; }
    setLocalSaved(false);
    const store = () => {
      if (bypassRef.current) return;
      try { sessionStorage.setItem(draftKey, snapshot); setLocalSaved(true); }
      catch { setLocalSaved(false); }
    };
    const timer = window.setTimeout(store, 450);
    window.addEventListener('pagehide', store);
    return () => { clearTimeout(timer); window.removeEventListener('pagehide', store); };
  }, [snapshot, draftKey, recovery, baseline, user?.id, dirty]);

  function restoreDraft() {
    if (!recovery) return;
    const html = DOMPurify.sanitize(deserializeContent(recovery.content), {
      USE_PROFILES: { html: true }, FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select'],
      FORBID_ATTR: ['style', 'id', 'name'],
    });
    if (editorRef.current) editorRef.current.innerHTML = html;
    setContent(html); setType(recovery.type); setTitle(recovery.title); setSummary(recovery.summary);
    setImages(recovery.images.slice(0, maxImages)); setCover(recovery.cover); setVideoUrl(recovery.videoUrl);
    setCategoryId(recovery.categoryId); setBoardId(recovery.boardId); setTags(recovery.tags);
    setLocation(recovery.location); setAllowComment(recovery.allowComment); setVisibility(recovery.visibility);
    setDeclaration(recovery.declaration); setScheduledAt(recovery.scheduledAt); setRecovery(null);
  }

  const wrapRef = React.useRef<HTMLDivElement>(null);
  const dragRef = React.useRef<{ startX: number; startW: number; maxW: number } | null>(null);
  const [selImg, setSelImg] = React.useState<HTMLImageElement | null>(null);
  const [imgBox, setImgBox] = React.useState<{ left: number; top: number; w: number; h: number } | null>(null);
  /** 选中图片的缩放框定位（相对编辑器外层 wrapper，手柄不进 innerHTML） */
  const placeImgBox = React.useCallback(() => {
    const img = selImg; const wrap = wrapRef.current;
    if (!img || !wrap || !img.isConnected) { setImgBox(null); return; }
    const r = img.getBoundingClientRect(); const wr = wrap.getBoundingClientRect();
    setImgBox({ left: r.right - wr.left, top: r.bottom - wr.top, w: r.width, h: r.height });
  }, [selImg]);
  React.useEffect(() => {
    placeImgBox();
    window.addEventListener('scroll', placeImgBox, true);
    window.addEventListener('resize', placeImgBox);
    return () => { window.removeEventListener('scroll', placeImgBox, true); window.removeEventListener('resize', placeImgBox); };
  }, [placeImgBox]);
  const onEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    setSelImg(t.tagName === 'IMG' ? (t as HTMLImageElement) : null);
  };
  /** 拖拽手柄缩放：写 width 属性（sanitize 白名单保留，详情页同尺寸生效） */
  const onHandleDown = (e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation();
    const img = selImg; const ed = editorRef.current;
    if (!img || !ed) return;
    dragRef.current = { startX: e.clientX, startW: img.getBoundingClientRect().width, maxW: ed.clientWidth };
    const move = (ev: MouseEvent) => {
      const d = dragRef.current; if (!d) return;
      const w = Math.max(40, Math.min(d.maxW, Math.round(d.startW + ev.clientX - d.startX)));
      img.setAttribute('width', String(w)); img.removeAttribute('height');
      placeImgBox();
    };
    const up = () => {
      dragRef.current = null;
      window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up);
      setContent(editorRef.current?.innerHTML || ''); placeImgBox();
    };
    window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
  };
  const resetImgWidth = () => {
    const img = selImg; if (!img) return;
    img.removeAttribute('width'); img.removeAttribute('height');
    setContent(editorRef.current?.innerHTML || ''); placeImgBox();
  };
  // 图文 / 视频 / 文章需创作者认证：未认证直接落到认证申请页（论坛 post 免认证）
  React.useEffect(() => { if (!loading && user && kind !== 'post' && !creator) router.replace('/settings/creator'); }, [loading, user, kind, creator, router]);
  const categories = (site?.categories || []).filter((c) => c.kind === (type === 'article' ? 'article' : type === 'work' ? 'work' : 'post'));
  React.useEffect(() => {
    if (kind !== 'post') return;
    api<{ id: number; name: string; slug: string; icon?: string }[]>('/boards').then((list) => {
      setBoards(list || []);
      const pre = board;
      if (pre && !dirtyRef.current && !sourceId) { const hit = (list || []).find((b) => b.slug === pre); if (hit) { setBoardId(String(hit.id)); setBaseline((b) => (b ? JSON.stringify({ ...JSON.parse(b), boardId: String(hit.id) }) : b)); } }
    }).catch(() => setBoards([]));
  }, [kind]);
  React.useEffect(() => {
    const id = Number(sourceId);
    if (!sourceId || !user) return;
    if (!Number.isSafeInteger(id) || id <= 0) { setLoadError('稿件地址无效'); return; }
    let current = true;
    api<{ content: Content }>(`/contents/${id}`).then(({ content: item }) => {
      if (!current) return;
      if (item.user_id !== user.id) { setLoadError('没有权限编辑'); return; }
      setOriginal(item);
      if (item.scheduled_at) {
        const date = new Date(item.scheduled_at);
        setScheduledAt(new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0,16));
      }
      setEditId(id); setType(item.type as Kind); setTitle(item.title || ''); setContent(item.content || ''); setSummary(item.summary || '');
      setImages(item.images || []); setCover(item.cover || ''); setVideoUrl(item.video_url || ''); setCategoryId(String(item.category_id || '')); setBoardId(String((item as any).board_id || ''));
      setTags((item.tags || []).map((t) => t.name).join(',')); setLocation(item.location || ''); setAllowComment(Boolean(item.allow_comment)); setVisibility(item.visibility || 'public'); setDeclaration(item.declaration || '');
      if (editorRef.current) editorRef.current.innerHTML = deserializeContent(item.content || '');
      setEditLoaded(true);
    }).catch((e) => { if (current) setLoadError(e.message || '稿件加载失败'); });
    return () => { current = false; };
  }, [user?.id]);
  /** 客户端探测视频分辨率/时长（上传元信息上报；失败返回 null 不阻断上传） */
  const probeVideoMeta = (file: File) => new Promise<{ width: number; height: number; duration: number } | null>((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    const finish = (r: { width: number; height: number; duration: number } | null) => { URL.revokeObjectURL(url); resolve(r); };
    const timer = setTimeout(() => finish(null), 8000);
    v.preload = 'metadata';
    v.onloadedmetadata = () => { clearTimeout(timer); finish({ width: v.videoWidth, height: v.videoHeight, duration: v.duration }); };
    v.onerror = () => { clearTimeout(timer); finish(null); };
    v.src = url;
  });
  const upload = async (file: File, target: UploadTarget) => {
    const fd = new FormData(); fd.append('file', file);
    if (target === 'video') {
      const meta = await probeVideoMeta(file);
      if (meta) { fd.append('width', String(meta.width)); fd.append('height', String(meta.height)); fd.append('duration', String(meta.duration)); }
    }
    const res = await apiFetch('/api/upload', { method: 'POST', credentials: 'include', body: fd });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.data?.url) throw new Error(json?.message || '上传失败，请重试');
    if (target === 'image') setImages((list) => [...list, json.data.url].slice(0, maxImages));
    else if (target === 'cover') setCover(json.data.url);
    else setVideoUrl(json.data.url);
  };

  const uploadFiles = async (input: HTMLInputElement, target: UploadTarget) => {
    if (!user || writeLock.current || saving) return;
    const files = Array.from(input.files || []);
    input.value = '';
    if (!files.length) return;
    if (target === 'image' && files.length + images.length > maxImages) {
      toast.error(`还可以添加 ${maxImages - images.length} 张图片`); return;
    }
    writeLock.current = true;
    if (target === 'video') setFieldError(null);
    try {
      for (const [index, file] of files.entries()) {
        setTransfer({ target, message: `上传中 ${index + 1}/${files.length}` });
        try {
          await upload(file, target);
        } catch (error) {
          const reason = error instanceof TypeError ? '网络异常，请重试' : (error as Error).message;
          setTransfer({ target, failed: true, message: `${file.name}：${reason}` });
          return;
        }
      }
      setTransfer(null);
    } finally { writeLock.current = false; }
  };
  const exec = (command: string, value?: string) => { editorRef.current?.focus(); document.execCommand(command, false, value); setContent(editorRef.current?.innerHTML || ''); };
  /**
   * 插入代码块。语言由用户选，不能写死 js ——
   * 写死的话用户贴 Python 会被按 JS 解析，语言标签也显示 javascript。
   * 占位符按各语言的注释语法给，插入后直接替换即可。
   *
   * 注意：这里不能用 `execCommand('insertHTML', '<pre>…')`。
   * 实测 Chrome/Edge 会把没有独立语义的块级元素（div / p / pre）降级成
   * 带内联样式的 `<span>`，`<pre>` 直接消失，详情页就没有代码块外壳了
   * （blockquote / h2 / ul / hr 反而能存活）。改用 Range + DOM 插入，
   * 元素结构原样保留。代价是这一步不进浏览器撤销栈，属于已知取舍。
   */
  const insertCode = (lang: string) => {
    const ed = editorRef.current;
    if (!ed) return;
    ed.focus();
    // 菜单打开期间选区会丢，优先恢复到打开菜单前的位置
    const sel = window.getSelection();
    let range: Range | null = null;
    if (savedRange.current && ed.contains(savedRange.current.startContainer)) range = savedRange.current;
    savedRange.current = null;
    if (!range && sel?.rangeCount && ed.contains(sel.getRangeAt(0).startContainer)) range = sel.getRangeAt(0);
    if (!range) {
      range = document.createRange();
      range.selectNodeContents(ed);
      range.collapse(false);
    }
    const marker =
      lang === 'plaintext' ? '在此输入代码'
      : lang === 'xml' ? '<!-- 在此输入代码 -->'
      : lang === 'css' || lang === 'json' ? '{ /* 在此输入代码 */ }'
      : lang === 'sql' || lang === 'lua' ? '-- 在此输入代码'
      : lang === 'python' || lang === 'bash' || lang === 'shell' || lang === 'powershell'
        || lang === 'yaml' || lang === 'dockerfile' || lang === 'nginx' || lang === 'ini'
        ? '# 在此输入代码'
      : '// 在此输入代码';

    range.deleteContents();
    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.className = `language-${lang}`;
    code.textContent = marker;
    pre.appendChild(code);
    // 代码块后面补一个空段落，否则光标没有地方继续写正文
    const after = document.createElement('p');
    after.appendChild(document.createElement('br'));
    const frag = document.createDocumentFragment();
    frag.appendChild(pre);
    frag.appendChild(after);

    // 代码块是块级元素，不能塞进段落里。浏览器默认按「光标位置」插入，
    // 正文有多段时结果会是 <div>第二段<pre>…</pre></div>，<p> 里套 <pre> 属于非法嵌套。
    // 所以先沿光标找到所在的块，把光标之后的内容拆成新块，再把代码块插在两块之间。
    const startEl = range.startContainer.nodeType === Node.TEXT_NODE
      ? range.startContainer.parentElement
      : (range.startContainer as Element);
    // 注意 pre 也要在列表里：光标停在已有代码块内（比如全选删除后留下的空 <pre>）时，
    // 不接管就会插出 <pre><pre>…</pre></pre> 这种嵌套。
    const holder = startEl?.closest?.('p,div,h1,h2,h3,h4,h5,h6,blockquote,li,pre') as HTMLElement | null;
    if (holder && holder !== ed && ed.contains(holder)) {
      // 光标本来就在代码块里时不要再拆块 —— 拆开会把一段代码断成两段，
      // 直接插到整个代码块后面即可。
      const insidePre = holder.tagName === 'PRE';
      if (!insidePre) {
        const tailRange = document.createRange();
        tailRange.setStart(range.endContainer, range.endOffset);
        tailRange.setEndAfter(holder.lastChild || holder);
        // 光标正好在段末时，(text,3) 与 (div,1) 不是同一个边界点，
        // 范围不算 collapsed，但抽出来是空的 —— 只看 collapsed 会留下一个空 div。
        const tailFrag = tailRange.extractContents();
        if ((tailFrag.textContent || '').length || tailFrag.querySelector('img,video,iframe,table,hr')) {
          const tail = holder.cloneNode(false) as HTMLElement;
          tail.appendChild(tailFrag);
          holder.after(tail);
        }
      }
      // <li> 里不能直接放 <pre>（ul/ol 只允许 li 子元素），插到整个列表之后
      const anchor = holder.tagName === 'LI' ? (holder.parentElement || holder) : holder;
      anchor.after(pre, after);
      // 光标落在空段落 / 空代码块里时，前半段会剩一个空壳，
      // 在正文里就是多出来的一行空白（两个代码块之间尤其明显），直接清掉。
      const holderEmpty = !(holder.textContent || '').trim()
        && !holder.querySelector('img,video,iframe,table,hr');
      if (holderEmpty && holder.parentElement) holder.remove();
    } else {
      range.insertNode(frag);
    }

    // Radix 关闭菜单时会把焦点还给触发按钮，必须抢回来，
    // 否则选区虽然在代码块里，敲键盘却打不进去。
    ed.focus();
    // 光标落在占位符上并全选，用户直接敲字就替换掉占位内容
    const caret = document.createRange();
    caret.selectNodeContents(code);
    sel?.removeAllRanges();
    sel?.addRange(caret);
    setContent(ed.innerHTML || '');
  };
  /** 打开代码块语言菜单前记下选区，否则插入位置会跑到文首 */
  const rememberSelection = () => {
    const sel = window.getSelection();
    if (sel?.rangeCount && editorRef.current?.contains(sel.getRangeAt(0).startContainer)) {
      savedRange.current = sel.getRangeAt(0).cloneRange();
    }
  };
  /**
   * 正文输入。除了同步 state，还负责清理「整篇被清空」后残留的空代码块。
   *
   * 全选删除后浏览器会留下一个空 `<pre>`，光标还在里面：接着打字会全写进代码块，
   * 回车也会被上面的块内换行逻辑接管，正文就变成代码了。
   * 放在 input 里而不是 keydown 里，是因为中文输入法 / `insertText` 不会触发 keydown。
   * 只在整篇一个字符都没有时清理，有其它内容时不动，避免误删正在编辑的块。
   */
  const onEditorInput = () => {
    const ed = editorRef.current;
    if (!ed) return;
    if (!(ed.textContent || '').trim()) ed.querySelectorAll('pre').forEach((p) => p.remove());
    if (selImg && !selImg.isConnected) setSelImg(null);
    setContent(ed.innerHTML || '');
    placeImgBox();
  };
  /**
   * 代码块内的回车 / Tab 需要自己接管。
   *
   * 浏览器默认行为是「拆块」：在 `<pre><code>` 里按回车会生成第二个 `<pre>`，
   * 详情页就变成两个各带标题栏和复制按钮的代码块，多行代码直接散架。
   * 这里改成插入换行文本节点，保持一个块。
   *
   * 回车一律在块内换行（与 Markdown / Notion 一致）—— 如果「在末尾回车就跳出块」，
   * 逐行敲代码的人每敲一行都会被弹出代码块。跳出代码块靠块后面那个空段落，
   * 或者按方向键下。
   */
  const onEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Enter' && e.key !== 'Tab') return;
    if (e.nativeEvent.isComposing) return;
    const sel = window.getSelection();
    if (!sel?.rangeCount) return;
    const range = sel.getRangeAt(0);
    const start = range.startContainer;
    const startEl = start.nodeType === Node.TEXT_NODE ? start.parentElement : (start as Element);
    const pre = startEl?.closest?.('pre');
    if (!pre || !editorRef.current?.contains(pre)) return;
    e.preventDefault();

    const ed = editorRef.current;
    const putCaret = (node: Node, offset: number) => {
      const r = document.createRange();
      r.setStart(node, offset);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
    };

    range.deleteContents();
    // Tab 在代码块里应该是缩进，而不是把焦点跳走
    const text = e.key === 'Tab' ? '  ' : '\n';
    const node = document.createTextNode(text);
    range.insertNode(node);
    putCaret(node, text.length);
    setContent(ed.innerHTML || '');
  };
  const insertTable = () => exec('insertHTML', '<table><thead><tr><th>表头 1</th><th>表头 2</th><th>表头 3</th></tr></thead><tbody><tr><td><br></td><td><br></td><td><br></td></tr><tr><td><br></td><td><br></td><td><br></td></tr></tbody></table><p><br></p>');
  const insertBili = () => {
    const raw = biliInput.trim();
    const bv = /BV[0-9A-Za-z]{10}/.exec(raw)?.[0];
    const av = /av(\d+)/i.exec(raw)?.[1];
    if (!bv && !av) { toast.error('未识别到 BV 号或 av 号，请粘贴 B 站视频链接'); return; }
    // contentEditable 会剥离 iframe：先插入占位块，保存时再转换为官方播放器。
    // 弹窗有焦点陷阱：必须先关闭弹窗、等焦点归还后再写入编辑器。
    const id = bv || `av${av}`;
    setBiliOpen(false); setBiliInput('');
    window.setTimeout(() => {
      const ed = editorRef.current;
      if (!ed) return;
      ed.focus();
      // 恢复打开弹窗前的光标位置，避免插入到文首
      const sel = window.getSelection();
      if (savedRange.current && ed.contains(savedRange.current.startContainer)) {
        sel?.removeAllRanges();
        sel?.addRange(savedRange.current);
      }
      document.execCommand('insertHTML', false, `<div class="bili-ph" data-bili="${id}"><br></div><p><br></p>`);
      setContent(ed.innerHTML);
      savedRange.current = null;
    }, 80);
  };
  /** 云盘选图插入：弹窗有焦点陷阱，先关弹窗、等焦点归还后恢复光标再写正文 */
  const insertDriveImages = (urls: string[]) => {
    setDriveOpen(false);
    window.setTimeout(() => {
      const ed = editorRef.current;
      if (!ed || !urls.length) return;
      ed.focus();
      const sel = window.getSelection();
      if (savedRange.current && ed.contains(savedRange.current.startContainer)) {
        sel?.removeAllRanges();
        sel?.addRange(savedRange.current);
      }
      const html = urls.map((u) => `<img src="${u.replace(/"/g, '%22')}" alt="">`).join('') + '<p><br></p>';
      document.execCommand('insertHTML', false, html);
      setContent(ed.innerHTML);
      savedRange.current = null;
    }, 80);
  };
  const biliFrame = (id: string) => {
    const query = id.startsWith('av') ? `aid=${id.slice(2)}` : `bvid=${id}`;
    return `<iframe src="https://player.bilibili.com/blackboard/newplayer.html?${query}&page=1&as_wide=1&high_quality=1&danmaku=0" allowfullscreen="true" frameborder="0" scrolling="no"></iframe>`;
  };
  const serializeContent = () => {
    const html = editorRef.current?.innerHTML || content;
    return html.replace(/<div\b[^>]*\bdata-bili="([^"]+)"[^>]*>\s*(?:<br\s*\/?>)?\s*<\/div>/gi, (_m, id) => biliFrame(String(id)));
  };
  const deserializeContent = (html: string) => html.replace(/<iframe\b[^>]*src="https:\/\/player\.bilibili\.com\/[^"]*"[^>]*>\s*<\/iframe>/gi, (m) => {
    const id = /bvid=(BV[0-9A-Za-z]{10})/.exec(m)?.[1] || (/aid=(\d+)/.exec(m)?.[1] ? `av${/aid=(\d+)/.exec(m)![1]}` : '');
    return id ? `<div class="bili-ph" data-bili="${id}"><br></div>` : m;
  });
  const submit = async (status: 'published' | 'draft', redirectTo?: string): Promise<boolean> => {
    if (!user || saving || writeLock.current || bypassRef.current) return false;
    if (sourceId && !original) return false;
    const parsed = manuscriptTags(tags.split(/[,，\n]/));
    const video = type === 'video' || original?.video_url ? videoUrl.trim() : '';
    if (status !== 'draft') {
      if (!title.trim()) { toast.error('请填写标题'); return false; }
      if (type === 'video' && !video) return invalid('video', '请上传视频或填写视频地址');
      if ((type === 'post' || type === 'article') && !(editorRef.current?.innerText ?? content).trim()) { toast.error('请填写正文'); return false; }
      if (type === 'work' && !images.length) { toast.error('请至少上传一张图片'); return false; }
    } else if (!canDraft) return false;
    if (video && !isVideoAddress(video)) return invalid('video', '请填写有效的视频地址');
    if (parsed.error) return invalid('tags', parsed.error);
    if (original?.status === 'published' && !window.confirm('提交修改后，如需复审，原稿将在审核期间暂时不可见。继续提交？')) return false;
    writeLock.current = true;
    setSaving(true);
    try {
      const payload = {
        type, format: type === 'work' ? 'image' : type === 'post' ? 'words' : type,
        title, content: serializeContent(), summary, images, cover, videoUrl: video, categoryId: categoryId ? Number(categoryId) : null, boardId: boardId ? Number(boardId) : null,
        tags: parsed.tags, location, allowComment, visibility, status, declaration, scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : null,
      };
      const item = editId ? await patch<Content>(`/contents/${editId}`, { ...payload, revision: original?.revision }) : await post<Content>('/contents', payload);
      void client.invalidateQueries();
      toast.success(({ draft:'已保存草稿', pending:'待审核', scheduled:'已定时', published:'已发布' } as Record<string,string>)[item.status] || '已保存');
      const href = item.type === 'article' ? `/article/${item.slug}` : item.type === 'work' ? `/work/${item.id}` : item.type === 'video' ? '/video/' + item.id : `/detail/${item.id}`;
      bypassRef.current = true;
      clearDraft();
      router.push(redirectTo ?? (item.status === 'published' ? href : '/content'));
      return true;
    } catch (e) { toast.error((e as Error).message); return false; }
    finally { writeLock.current = false; setSaving(false); }
  };
  /** 离开弹窗：存草稿后去原本要去的页面；校验/保存失败则留在本页 */
  const leaveWithDraft = async () => {
    const ok = await submit('draft', pendingHref.current || '/content');
    if (ok) setLeaveOpen(false);
  };
  const leaveWithoutSave = () => {
    bypassRef.current = true;
    clearDraft();
    setLeaveOpen(false);
    router.push(pendingHref.current || '/content');
  };
  if (loadError) return <div className="page-wrap py-8 text-center" role="alert">{loadError} <Link className="text-primary" href="/content">返回稿件列表</Link></div>;
  const typeTabs: { key: Kind; label: string }[] = kind === 'article' ? [{ key: 'article', label: '文章' }] : kind === 'work' ? [{ key: 'work', label: '图文' }] : kind === 'video' ? [{ key: 'video', label: '视频' }] : [{ key: 'post', label: '帖子' }, { key: 'video', label: '视频' }];
  return (
    <div className="publish-editor page-wrap max-w-6xl py-4">
      <div className="mb-3 flex items-center gap-2"><Link href="/content" className="card-surface rounded-md p-1.5"><ArrowLeft className="size-4" /></Link><h1 className="text-lg font-bold">{editId ? '编辑内容' : kind === 'article' ? '写文章' : kind === 'work' ? '发布图文' : '发布内容'}</h1>
        <span role="status" className="ml-auto shrink-0 text-xs text-muted-foreground">{!transfer && localSaved ? '本页已暂存' : ''}</span>
      </div>
      <Dialog open={!!recovery} onOpenChange={v => { if (!v) restoreDraft(); }}>
        <DialogContent className="max-w-sm" onOpenAutoFocus={e => { e.preventDefault(); restoreButton.current?.focus(); }}>
          <DialogTitle>恢复未提交的内容？</DialogTitle>
          <DialogDescription className="line-clamp-2 break-all text-sm">{recovery?.title || '此标签页保留了一份编辑记录。'}</DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => { clearDraft(); setRecovery(null); }}>放弃暂存</Button>
            <Button ref={restoreButton} onClick={restoreDraft}>恢复编辑</Button>
          </div>
        </DialogContent>
      </Dialog>
      {/* 移动端必须显式 grid-cols-1：默认的 auto 列宽会按内容 max-content 撑开，
          正文里一行长代码（或长链接）就能把整页撑出横向滚动条。 */}
      <div inert={saving || (!!sourceId && !editLoaded)} aria-busy={!!sourceId && !editLoaded} className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_248px] lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0 space-y-3">
          <div className="card-surface p-4">
            <div className="flex gap-1">{typeTabs.filter(t => !original || original.type === t.key).map((t) => <button key={t.key} disabled={uploading} onClick={() => { setType(t.key); setFieldError(null); setTransfer(null); }} className={cn('rounded-md px-3 py-1.5 text-xs max-md:py-2', type === t.key ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground')}>{t.label}</button>)}</div>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="请输入标题（必填）" maxLength={255} className="mt-3 h-11 border-0 bg-muted/60 text-base font-medium focus:ring-0" />
            {kind !== 'work' ? (
              <>
                <div role="group" aria-label="正文格式" className="editor-tools mt-3 flex flex-wrap items-center gap-0.5 border-b border-border pb-2 text-muted-foreground">
                  <ToolbarButton onClick={() => exec('undo')} icon={<Undo2 />} title="撤销" />
                  <ToolbarButton onClick={() => exec('redo')} icon={<Redo2 />} title="重做" />
                  <span className="mx-1 h-4 w-px bg-border" />
                  <ToolbarButton onClick={() => exec('formatBlock', 'p')} icon={<Pilcrow />} title="正文" />
                  <ToolbarButton onClick={() => exec('formatBlock', 'h1')} icon={<Heading1 />} title="一级标题" />
                  <ToolbarButton onClick={() => exec('formatBlock', 'h2')} icon={<Heading2 />} title="二级标题" />
                  <ToolbarButton onClick={() => exec('formatBlock', 'h3')} icon={<Heading3 />} title="三级标题" />
                  <span className="mx-1 h-4 w-px bg-border" />
                  <ToolbarButton onClick={() => exec('bold')} icon={<Bold />} title="加粗" />
                  <ToolbarButton onClick={() => exec('italic')} icon={<Italic />} title="斜体" />
                  <ToolbarButton onClick={() => exec('underline')} icon={<Underline />} title="下划线" />
                  <ToolbarButton onClick={() => exec('strikeThrough')} icon={<Strikethrough />} title="删除线" />
                  <span className="mx-1 h-4 w-px bg-border" />
                  <ToolbarButton onClick={() => exec('insertUnorderedList')} icon={<List />} title="无序列表" />
                  <ToolbarButton onClick={() => exec('insertOrderedList')} icon={<ListOrdered />} title="有序列表" />
                  <ToolbarButton onClick={() => exec('formatBlock', 'blockquote')} icon={<Quote />} title="引用" />
                  <span className="mx-1 h-4 w-px bg-border" />
                  <ToolbarButton onClick={() => exec('justifyLeft')} icon={<AlignLeft />} title="左对齐" />
                  <ToolbarButton onClick={() => exec('justifyCenter')} icon={<AlignCenter />} title="居中" />
                  <ToolbarButton onClick={() => exec('justifyRight')} icon={<AlignRight />} title="右对齐" />
                  <span className="mx-1 h-4 w-px bg-border" />
                  <ToolbarButton onClick={() => { const url = prompt('链接地址'); if (url) exec('createLink', url); }} icon={<Link2 />} title="插入链接" />
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        onPointerDown={rememberSelection}
                        title="代码块"
                        aria-label="代码块"
                        className="rounded p-1.5 hover:bg-muted max-md:p-2 [&_svg]:size-3.5 [&_svg]:max-md:size-4"
                      >
                        <Code2 />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="start"
                      className="max-h-72 overflow-y-auto"
                      // 选完语言焦点要落到正文，不能让 Radix 还给触发按钮
                      onCloseAutoFocus={(e) => e.preventDefault()}
                    >
                      {EDITOR_LANGS.map((lang) => (
                        <DropdownMenuItem
                          key={lang}
                          // 菜单关闭时焦点还在菜单里，延后一拍再写编辑器，
                          // 否则 execCommand 作用不到正文
                          onSelect={() => window.setTimeout(() => insertCode(lang), 0)}
                        >
                          {LANG_LABELS[lang] || lang}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <ToolbarButton onClick={insertTable} icon={<Table2 />} title="表格" />
                  <ToolbarButton onClick={() => { const sel = window.getSelection(); if (sel?.rangeCount && editorRef.current?.contains(sel.getRangeAt(0).startContainer)) savedRange.current = sel.getRangeAt(0).cloneRange(); setBiliOpen(true); }} icon={<MonitorPlay />} title="B 站视频" />
                  <ToolbarButton onClick={() => exec('insertHorizontalRule')} icon={<Minus />} title="分隔线" />
                  <ToolbarButton onClick={() => { exec('removeFormat'); exec('unlink'); }} icon={<RemoveFormatting />} title="清除格式" />
                  <span className="mx-1 h-4 w-px bg-border" />
                  <label className="relative inline-flex cursor-pointer items-center rounded p-1.5 hover:bg-muted" title="文字颜色">
                    <Baseline className="size-3.5" />
                    <input type="color" defaultValue="#1e80ff" className="absolute inset-0 size-full cursor-pointer opacity-0" onChange={(e) => exec('foreColor', e.target.value)} />
                  </label>
                  <label className="relative inline-flex cursor-pointer items-center rounded p-1.5 hover:bg-muted" title="背景高亮">
                    <Highlighter className="size-3.5" />
                    <input type="color" defaultValue="#fff3a3" className="absolute inset-0 size-full cursor-pointer opacity-0" onChange={(e) => exec('hiliteColor', e.target.value)} />
                  </label>
                  <span className="mx-1 h-4 w-px bg-border" />
                  {creator || kind !== 'post' ? <label className="inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-xs hover:bg-muted"><ImagePlus className="size-3.5" />图片<input type="file" disabled={uploading || saving} accept="image/*" multiple className="hidden" onChange={(e) => uploadFiles(e.currentTarget, 'image')} /></label> : null}
                  {creator ? <ToolbarButton onClick={() => { const sel = window.getSelection(); if (sel?.rangeCount && editorRef.current?.contains(sel.getRangeAt(0).startContainer)) savedRange.current = sel.getRangeAt(0).cloneRange(); setDriveOpen(true); }} icon={<HardDrive />} title="云盘图片" /> : null}

                </div>
                <div className="relative" ref={wrapRef}>
                  <div ref={editorRef} contentEditable suppressContentEditableWarning onInput={onEditorInput} onKeyDown={onEditorKeyDown} onClick={onEditorClick} data-placeholder={type === 'video' ? '视频介绍（选填）' : '写点什么吧...'} role="textbox" aria-label="正文" aria-multiline="true" className="rich-text min-h-[420px] py-3 outline-none empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)]" />
                  {selImg && imgBox ? (
                    <>
                      <span className="pointer-events-none absolute z-10 rounded border border-primary/60" style={{ left: imgBox.left - imgBox.w, top: imgBox.top - imgBox.h, width: imgBox.w, height: imgBox.h }} />
                      <span className="pointer-events-none absolute z-10 -translate-x-full -translate-y-full rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white" style={{ left: imgBox.left - 6, top: imgBox.top - 6 }}>{Math.round(imgBox.w)}px</span>
                      <button type="button" title="拖动缩放，双击恢复原宽" aria-label="缩放图片" onMouseDown={onHandleDown} onDoubleClick={resetImgWidth} className="absolute z-10 size-3.5 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize rounded-sm border border-white bg-primary shadow" style={{ left: imgBox.left, top: imgBox.top }} />
                    </>
                  ) : null}
                </div>
              </>
            ) : null}
            {type === 'video' ? (
              <div className="mt-3 space-y-2"><label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground"><VideoIcon className="size-4" />上传视频文件<input type="file" disabled={uploading || saving} accept="video/*" className="hidden" onChange={(e) => uploadFiles(e.currentTarget, 'video')} /></label>
                <Input ref={videoInput} value={videoUrl} aria-label="视频地址" disabled={uploading}
                  aria-invalid={fieldError?.field === 'video'} aria-describedby={fieldError?.field === 'video' ? 'video-error' : undefined}
                  onChange={e => { setVideoUrl(e.target.value); setFieldError(null); if (transfer?.target === 'video') setTransfer(null); }} placeholder="或填写视频外链地址" />
                {uploadMessage('video')}
                {fieldError?.field === 'video' && <p id="video-error" role="alert" className="text-xs text-destructive">{fieldError.message}</p>}
              </div>
            ) : null}
            {kind === 'post' && !creator ? (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-dashed border-border bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground">
                <ImagePlus className="size-3.5 shrink-0" />
                <span>论坛发帖仅支持纯文本。想上传图片或视频？</span>
                <Link href="/settings/creator" className="ml-auto shrink-0 text-primary">去申请创作者认证</Link>
              </div>
            ) : (
              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">{images.map((src) => <div key={src} className="group relative aspect-square overflow-hidden rounded-lg bg-muted"><img src={src} {...thumbAttrs(src, '(max-width: 640px) 30vw, 110px')} alt="" className="size-full object-cover" /><button type="button" aria-label="移除图片" disabled={uploading} onClick={() => setImages(images.filter((x) => x !== src))} className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white max-md:p-1.5"><X className="size-3" /></button></div>)}{images.length < maxImages ? <label className="grid aspect-square cursor-pointer place-items-center rounded-lg border border-dashed border-border text-muted-foreground hover:border-primary/40"><Plus className="size-5" /><input type="file" disabled={uploading || saving} accept="image/*" multiple className="hidden" onChange={(e) => uploadFiles(e.currentTarget, 'image')} /></label> : null}</div>
            )}
            {uploadMessage('image')}
          </div>
          {kind === 'article' || kind === 'work' ? <div className="card-surface p-4"><label className="text-xs text-muted-foreground">{kind === 'work' ? '简介' : '摘要'}</label><Textarea value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={500} placeholder={kind === 'work' ? '介绍一下这组图文（选填）' : '一句话介绍这篇文章（选填）'} className="mt-1 min-h-20" /></div> : null}
        </div>
        <aside className="space-y-3">
          <div className="card-surface p-4">
            <h3 className="mb-3 text-sm font-semibold">发布设置</h3>
            <label className="block text-xs text-muted-foreground">分类</label>
            <SelectField label="分类" value={categoryId} onChange={setCategoryId} options={[{ value: '', label: '选择分类' }, ...categories.map(c => ({ value: String(c.id), label: c.name }))]} className="mt-1" />
            {type === 'post' && boards.length ? (<>
              <label className="mt-3 block text-xs text-muted-foreground">社区板块</label>
              <SelectField label="社区板块" value={boardId} onChange={setBoardId} options={[{ value: '', label: '不归属板块' }, ...boards.map(b => ({ value: String(b.id), label: b.name }))]} className="mt-1" />
            </>) : null}
            <div className="mt-3">
              <label htmlFor="post-tags" className="block text-xs text-muted-foreground">标签（逗号分隔）</label>
              <Textarea rows={1} id="post-tags" ref={tagsInput} value={tags} onChange={e => { setTags(e.target.value); setFieldError(null); }}
                aria-invalid={fieldError?.field === 'tags'} aria-describedby={fieldError?.field === 'tags' ? 'tags-error' : undefined}
                placeholder="插画, 日常" className="mt-1 min-h-9 max-h-32 resize-none py-2 text-sm [field-sizing:content]" />
              {fieldError?.field === 'tags' && <p id="tags-error" role="alert" className="mt-1 text-xs text-destructive">{fieldError.message}</p>}
            </div>
            <label className="mt-3 block text-xs text-muted-foreground">位置</label>
            <div className="relative mt-1"><MapPin className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" /><Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="所在位置（选填）" className="pl-8 text-sm" /></div>
            <label className="mt-3 block text-xs text-muted-foreground">可见范围</label>
            <SelectField label="可见范围" value={visibility} onChange={setVisibility} options={[{ value: 'public', label: '公开' }, { value: 'followers', label: '仅关注者' }, { value: 'private', label: '仅自己' }]} className="mt-1" />
            <div className="mt-3 rounded-lg border border-border bg-muted/40 px-3 py-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <label htmlFor="content-allow-comment" className="block cursor-pointer text-xs font-medium text-foreground">开启该内容的评论</label>
                  <p className="mt-0.5 text-[10px] leading-4 text-muted-foreground">关闭后仅该内容不可评论，已有评论仍会保留</p>
                </div>
                <Switch id="content-allow-comment" aria-label="开启该内容的评论" checked={allowComment} onCheckedChange={setAllowComment} />
              </div>
              {site?.features.comment === false ? <p role="status" className="mt-2 border-t border-border/60 pt-2 text-[10px] leading-4 text-amber-700 dark:text-amber-400">全站评论区目前已关闭，恢复后此开关才会生效。</p> : null}
            </div>
            <label className="mt-3 block text-xs text-muted-foreground">声明</label>
            <SelectField label="声明" value={declaration} onChange={setDeclaration} options={[{ value: '', label: '无声明' }, { value: 'original', label: '原创' }, { value: 'repost', label: '转载' }, { value: 'ai', label: 'AI 辅助创作' }]} className="mt-1" />
            <label className="mt-3 block text-xs text-muted-foreground">定时发布</label>
            <Input type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} className="mt-1 text-sm" />
            {kind === 'article' ? <div className="mt-3"><label className="text-xs text-muted-foreground">封面图</label><div className="mt-1 flex flex-wrap items-center gap-2">{cover ? <><img src={cover} {...thumbAttrs(cover, '48px')} alt="" className="size-12 rounded object-cover" /><button onClick={() => setCover('')} className="text-[10px] text-red-500">移除</button></> : null}<label className="flex cursor-pointer items-center gap-1 rounded border border-dashed border-border p-2 text-[10px] text-muted-foreground hover:border-primary/40"><Upload className="size-3" />上传封面<input type="file" disabled={uploading || saving} accept="image/*" className="hidden" onChange={(e) => uploadFiles(e.currentTarget, 'cover')} /></label>{creator ? <button type="button" onClick={() => setCoverDriveOpen(true)} className="flex items-center gap-1 rounded border border-dashed border-border p-2 text-[10px] text-muted-foreground hover:border-primary/40"><HardDrive className="size-3" />云盘选择</button> : null}</div></div> : null}
            {uploadMessage('cover')}
          </div>
          <div className="card-surface p-4">
            <Button className="w-full" onClick={() => submit('published')} disabled={saving || uploading}>{saving ? <Loader2 className="animate-spin" /> : null}{editId ? '保存修改' : '发布'}</Button>
            {canDraft && <Button variant="outline" className="mt-2 w-full" onClick={() => submit('draft')} disabled={saving || uploading}>保存草稿</Button>}
            <p className="mt-2 text-center text-[10px] text-muted-foreground">发布即表示同意社区规则</p>
          </div>
        </aside>
      </div>
      <CloudDrivePicker open={driveOpen} onClose={() => setDriveOpen(false)} onInsert={insertDriveImages} />
      <CloudDrivePicker open={coverDriveOpen} onClose={() => setCoverDriveOpen(false)} single onInsert={(urls) => { if (urls[0]) setCover(urls[0]); setCoverDriveOpen(false); }} />
      <Dialog open={biliOpen} onOpenChange={setBiliOpen}>
        <DialogContent className="max-w-sm">
          <DialogTitle>插入 B 站视频</DialogTitle>
          <p className="text-xs leading-5 text-muted-foreground">粘贴 B 站视频链接或 BV 号 / av 号，将以官方播放器嵌入正文（16:9）。</p>
          <Input value={biliInput} onChange={(e) => setBiliInput(e.target.value)} placeholder="https://www.bilibili.com/video/BV… 或 BV… / av…" className="h-9 text-xs" autoFocus />
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setBiliOpen(false)}>取消</Button>
            <Button size="sm" onClick={insertBili}>插入</Button>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={leaveOpen} onOpenChange={(o) => { if (!o) setLeaveOpen(false); }}>
        <DialogContent className="max-w-sm">
          <DialogTitle>离开创作页面？</DialogTitle>
          <p className="text-xs leading-5 text-muted-foreground">{canDraft ? '要先存为草稿再离开吗？' : '修改尚未保存，确定离开吗？'}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setLeaveOpen(false)}>取消</Button>
            <Button variant="outline" size="sm" onClick={leaveWithoutSave} disabled={uploading || saving}>不保存退出</Button>
            {canDraft && <Button size="sm" onClick={leaveWithDraft} disabled={saving || uploading}>{saving ? <Loader2 className="animate-spin" /> : null}{editId ? '保存并离开' : '存草稿并离开'}</Button>}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ToolbarButton({ icon, onClick, title }: { icon: React.ReactNode; onClick: () => void; title?: string }) {
  /* mousedown 阻止默认行为：点击工具栏不夺走编辑区选区，格式命令作用于当前选中文字 */
  return <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onClick} title={title} aria-label={title} className="rounded p-1.5 hover:bg-muted max-md:p-2 [&_svg]:size-3.5 [&_svg]:max-md:size-4">{icon}</button>;
}
