'use client';
import * as React from 'react';
import { ChevronDown, ListTree } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ImageViewer } from '@/components/image-viewer';
import { lazyify } from '@/lib/lazy-media';
import { highlightCodes } from '@/lib/highlight';
import { resolveLang } from '@/lib/highlight-langs';

export interface TocItem { id: string; text: string; level: number }

/**
 * 富文本 HTML 预处理：给正文图片补上原生懒加载属性。
 * 在 SSR 输出的 HTML 里就带上 loading="lazy" + decoding="async"，
 * 浏览器解析到标签就排进懒加载队列，不必等 React 注水后再靠 JS 扫描。
 */
/** lucide image-off 图标串：正文配图为原生 DOM，失败占位直接内联 svg */
const IMAGE_OFF_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="2" x2="22" y1="2" y2="22"/><path d="M10.41 10.41a2 2 0 1 1-2.83-2.83"/><line x1="13.5" x2="6" y1="13.5" y2="21"/><line x1="18" x2="21" y1="12" y2="15"/><path d="M3.59 3.59A1.99 1.99 0 0 0 3 5v14a2 2 0 0 0 2 2h14c.55 0 1.052-.22 1.41-.59"/><path d="M21 15V5a2 2 0 0 0-2-2H9"/></svg>';

function withLazyImages(html: string): string {
  // 只处理 <img ...>，跳过已经有 loading 声明的，避免重复
  return html.replace(/<img\b([^>]*)>/gi, (whole, attrs: string) => {
    if (/\bloading\s*=/i.test(attrs)) return whole;
    const extra = ' loading="lazy" decoding="async"';
    return `<img${attrs}${extra}>`;
  });
}

/**
 * 富文本正文渲染：在服务端 sanitize 后的 HTML 之上做确定性增强——
 * 标题锚点（供目录）、代码块外壳（语言标签＋复制）、表格横向滚动容器、B 站播放器 16:9 容器。
 */
export function RichContent({ html, className, onToc }: { html: string; className?: string; onToc?: (items: TocItem[]) => void }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const tocCb = React.useRef(onToc);
  tocCb.current = onToc;
  const [viewer, setViewer] = React.useState<{ images: string[]; index: number } | null>(null);
  const lazyHtml = React.useMemo(() => withLazyImages(html), [html]);
  React.useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const toc: TocItem[] = [];
    root.querySelectorAll('h2, h3').forEach((h, i) => {
      const id = `sec-${i}`;
      h.id = id;
      toc.push({ id, text: (h.textContent || '').trim(), level: h.tagName === 'H2' ? 2 : 3 });
    });

    root.querySelectorAll('pre').forEach((pre) => {
      // 幂等：这个 effect 在开发模式下会跑两次（StrictMode），
      // 生产环境也可能因为 html 变化重跑。已经套过外壳的块必须跳过，
      // 否则会一层套一层（9 个块变 18 个，bar 里出现两个语言标签）。
      // 用 closest 而不是 parentElement：能穿透任意层已存在的嵌套。
      if (pre.closest('.code-block')) return;
      const code = pre.querySelector('code');
      // 语言来源优先级：code.language-xxx → code.lang-xxx → pre[data-lang] → pre[data-language]
      // 注意不能把 `language-xx` 用类名写回 code：会和已有的 `language-html`
      // 同时存在，有的高亮器按第一个类名走，会认错语言
      const raw = /(?:language|lang)-([\w+#.-]+)/i.exec(code?.className || '')?.[1]
        || pre.getAttribute('data-lang') || pre.getAttribute('data-language') || '';
      const lang = resolveLang(raw);
      const wrap = document.createElement('div');
      wrap.className = 'code-block';
      const bar = document.createElement('div');
      bar.className = 'code-bar';
      const label = document.createElement('span');
      label.className = 'code-lang';
      // 没标语言时显示「text」：高亮器不做自动猜测，猜错比不高亮更难看
      label.textContent = lang || 'text';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('data-copy', '1');
      btn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg><span>复制</span>';
      bar.append(label, btn);
      pre.replaceWith(wrap);
      wrap.append(bar, pre);
      // 归一后的语言放在 data-lang 上，高亮器读它，不去动 class
      if (code && lang) code.setAttribute('data-lang', lang);
    });
    // 代码高亮：只处理上面套好外壳的 <pre><code>，未标语言的原样保留。
    // 异步加载 hljs，不阻塞正文渲染；没有带语言的代码块时不会加载任何东西。
    void highlightCodes(root);
    root.querySelectorAll('table').forEach((table) => {
      // 同 code-block：effect 会重跑，用 closest 兜住已套过的块
      if (table.closest('.table-wrap')) return;
      const wrap = document.createElement('div');
      wrap.className = 'table-wrap';
      table.replaceWith(wrap);
      wrap.append(table);
    });
    root.querySelectorAll('iframe').forEach((frame) => {
      if (frame.closest('.video-embed')) return;
      const wrap = document.createElement('div');
      wrap.className = 'video-embed';
      frame.replaceWith(wrap);
      wrap.append(frame);
    });
    // 正文配图加载失败：换成「媒体加载失败」占位块，不留空白 / 碎图标
    root.querySelectorAll('img').forEach((node) => {
      const img = node as HTMLImageElement;
      if (img.dataset.failBound || !img.getAttribute('src')) return;
      img.dataset.failBound = '1';
      const fail = () => {
        const box = document.createElement('span');
        box.className = 'media-failure';
        box.setAttribute('role', 'img');
        box.setAttribute('aria-label', '媒体加载失败');
        box.innerHTML = `${IMAGE_OFF_SVG}<span>媒体加载失败</span>`;
        img.replaceWith(box);
      };
      if (img.complete && img.naturalWidth === 0) fail();
      else img.addEventListener('error', fail, { once: true });
    });
    // 兜底：正文里的图片与内嵌 iframe 交给全局观察器（节点增删后也会重新登记）
    lazyify(root);
    tocCb.current?.(toc);
    const onClick = async (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      const btn = target.closest?.('[data-copy]') as HTMLElement | null;
      if (btn) {
        const pre = btn.closest('.code-block')?.querySelector('pre');
        if (!pre) return;
        try {
          await navigator.clipboard.writeText(pre.textContent || '');
          const span = btn.querySelector('span');
          if (span) span.textContent = '已复制';
          btn.classList.add('copied');
          window.setTimeout(() => { if (span) span.textContent = '复制'; btn.classList.remove('copied'); }, 1600);
        } catch { /* 剪贴板不可用时静默 */ }
        return;
      }
      // 正文图片共用预览，带链接的图片保留原跳转
      const img = target.closest?.('img') as HTMLImageElement | null;
      if (!img || img.closest('a')) return;
      const images = Array.from(root.querySelectorAll('img')).filter((im) => !im.closest('a')).map((im) => im.getAttribute('src') || '').filter(Boolean);
      if (!images.length) return;
      const i = images.indexOf(img.getAttribute('src') || '');
      setViewer({ images, index: i < 0 ? 0 : i });
    };
    root.addEventListener('click', onClick);
    return () => root.removeEventListener('click', onClick);
  }, [lazyHtml]);
  return (
    <>
      <div ref={ref} className={cn(className, 'rich-text')} dangerouslySetInnerHTML={{ __html: lazyHtml }} />
      {viewer ? <ImageViewer images={viewer.images} index={viewer.index} onIndexChange={(i) => setViewer((v) => (v ? { ...v, index: i } : v))} onClose={() => setViewer(null)} /> : null}
    </>
  );
}

/** 桌面侧栏目录卡：默认折叠为固定条数，避免目录过长把侧栏撑出滚动条 */
export function TocCard({ toc, title = '目录' }: { toc: TocItem[]; title?: string }) {
  const active = useActiveHeading(toc);
  const [expanded, setExpanded] = React.useState(false);
  const LIMIT = 8;
  React.useEffect(() => { setExpanded(false); }, [toc]);
  if (!toc.length) return null;
  const shown = expanded ? toc : toc.slice(0, LIMIT);
  return (
    <div className="card-surface p-4">
      <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
        <ListTree aria-hidden className="size-4 shrink-0 text-primary" />
        {title}
        <span className="stat-num text-[10px] font-normal text-muted-foreground">{toc.length} 节</span>
      </h3>
      <nav className="toc-nav space-y-0.5">
        {shown.map((item) => (
          <button
            key={item.id}
            onClick={() => document.getElementById(item.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className={cn(
              'block w-full truncate border-l-2 py-1 pl-2.5 text-left text-xs leading-5 transition-colors',
              item.level === 3 && 'pl-5',
              active === item.id ? 'border-primary font-medium text-primary' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {item.text}
          </button>
        ))}
      </nav>
      {toc.length > LIMIT ? (
        <button
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="mt-1.5 flex w-full items-center justify-center gap-1 border-t border-border pt-1.5 text-[10px] font-medium text-foreground/60 transition-colors hover:text-primary"
        >
          {expanded ? '收起目录' : `展开全部 ${toc.length} 节`}
          <ChevronDown className={cn('size-3 transition-transform', expanded && 'rotate-180')} />
        </button>
      ) : null}
    </div>
  );
}

/** 移动端目录：正文上方可折叠卡 */
export function TocCollapse({ toc }: { toc: TocItem[] }) {
  const [open, setOpen] = React.useState(false);
  const active = useActiveHeading(toc);
  if (!toc.length) return null;
  return (
    <div className="mt-3 rounded-md border border-border lg:hidden">
      <button onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-1.5 px-3 py-2.5 text-xs font-medium" aria-expanded={open}>
        <ListTree aria-hidden className="size-4 shrink-0 text-primary" />
        目录
        <span className="stat-num ml-auto text-[10px] font-normal text-muted-foreground">{toc.length} 节</span>
        <span className={cn('text-[10px] text-muted-foreground transition-transform', open && 'rotate-90')}>›</span>
      </button>
      {open ? (
        <nav className="max-h-64 space-y-0.5 overflow-y-auto border-t border-border px-3 py-2">
          {toc.map((item) => (
            <button
              key={item.id}
              onClick={() => { setOpen(false); document.getElementById(item.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}
              className={cn('block w-full truncate py-1 text-left text-xs leading-5', item.level === 3 && 'pl-3', active === item.id ? 'font-medium text-primary' : 'text-muted-foreground')}
            >
              {item.text}
            </button>
          ))}
        </nav>
      ) : null}
    </div>
  );
}

function useActiveHeading(toc: TocItem[]) {
  const [active, setActive] = React.useState('');
  React.useEffect(() => {
    if (!toc.length) return;
    const onScroll = () => {
      let current = toc[0]?.id || '';
      for (const item of toc) {
        const el = document.getElementById(item.id);
        if (el && el.getBoundingClientRect().top <= 96) current = item.id;
      }
      setActive(current);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [toc]);
  return active;
}