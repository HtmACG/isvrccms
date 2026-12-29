/**
 * 全局媒体懒加载（JS 主动接管，viewport 驱动）
 *
 * 为什么不能只靠原生 loading="lazy"：
 *   SSR 输出的 <img> 在解析时同级 Tailwind 样式还没生效、卡片也没排版，
 *   浏览器拿到的位置是错的，会误判「在视口内」而一次性加载全部图片。
 *   实测首页 36 张图里有 20 张在视口下方却被提前解码。
 *   所以这里在注水后主动接管：把离视口远的 src 摘掉存进 data-lazy-src，
 *   IntersectionObserver 判定接近视口时再写回，真正做到按需加载。
 *
 * 安全边界：
 *   - 已在视口附近的不动（绝不先加载再卸载，不会闪）
 *   - 已加载完成的图不动（流量已付，摘下来只会闪白）
 *   - 小图标/头像不接管（收益小于闪烁风险）
 *   - 摘 src 前冻结宽高，避免布局跳动
 *   - IntersectionObserver 不可用时整体降级为浏览器原生行为
 */

const LAZY_ATTR = 'data-lazy-src';
const WATCHED = 'data-lazy-watch';
/** 提前量：距视口还有这么多像素就开始加载，滚到时刚好加载完 */
const MARGIN = 400;

type Media = HTMLImageElement | HTMLVideoElement;
let io: IntersectionObserver | null = null;
/** 盯着 pending 节点的尺寸：从 0×0 变为有尺寸时立刻补判一次 */
let ro: ResizeObserver | null = null;
let started = false;

/**
 * 已处理过的节点集合。
 *
 * 为什么不用 data-lazy-watch 属性记状态：
 * 这个脚本在 React 水合完成之前就在改动 DOM 属性，React 会把这些
 * 「服务端没有、客户端突然多出来」的属性判为水合不一致，
 * 在控制台刷出整棵树的 diff 告警。用 WeakSet 记状态既不写 DOM、
 * 也不会拖住元素导致内存泄漏（元素被回收时条目自动消失）。
 */
const SEEN = new WeakSet<Element>();
type Mark = 'near' | 'deferred' | 'pending' | 'small';
function mark(el: Element, m: Mark) {
  SEEN.add(el);
  // pending 要能被全局兜底扫描复查，所以额外留一个标记；
  // 它只在「节点此刻确实量不到尺寸」时写入，此时 React 尚未产出可见 DOM。
  if (m === 'pending') el.setAttribute(WATCHED, 'pending');
  else if (el.getAttribute(WATCHED) === 'pending') el.removeAttribute(WATCHED);
}
/** 返回该节点已有的结论；pending 会返回 'pending' 等待复查，其余一律视为已定论 */
function marked(el: Element): Exclude<Mark, 'deferred'> | null {
  if (!SEEN.has(el)) return null;
  if (el.getAttribute(WATCHED) === 'pending') return 'pending';
  return 'near';
}

function getResizeObserver(): ResizeObserver | null {
  if (ro) return ro;
  if (typeof window === 'undefined' || typeof ResizeObserver === 'undefined') return null;
  ro = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const el = entry.target as Media;
      ro?.unobserve(el);
      if (marked(el) !== 'pending') continue;
      if (entry.contentRect.width > 0 || entry.contentRect.height > 0) maybeDefer(el);
    }
  });
  return ro;
}

function getObserver(): IntersectionObserver | null {
  if (io) return io;
  if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return null;
  io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        io?.unobserve(entry.target);
        reveal(entry.target as Media);
      }
    },
    { rootMargin: `${MARGIN}px 0px`, threshold: 0 },
  );
  return io;
}

/** 把真实资源挂回元素并开始加载 */
function reveal(el: Media) {
  const src = el.getAttribute(LAZY_ATTR);
  if (!src) return;
  el.removeAttribute(LAZY_ATTR);
  mark(el, 'near');
  if (el.getAttribute('loading') === 'lazy') el.removeAttribute('loading');

  if (el.tagName === 'VIDEO') {
    const video = el as HTMLVideoElement;
    video.preload = 'metadata';
    video.setAttribute('src', src);
    try { video.load(); } catch { /* 部分机型 load() 会抛，忽略 */ }
    return;
  }

  const img = el as HTMLImageElement;
  const done = () => { img.style.opacity = '1'; };
  if (!img.complete) img.style.transition = 'opacity 180ms ease';
  img.addEventListener('load', done, { once: true });
  img.addEventListener('error', done, { once: true });
  img.setAttribute('src', src);
  if (img.complete) done();
}

function nearViewport(rect: DOMRect) {
  return rect.bottom > -MARGIN && rect.top < window.innerHeight + MARGIN;
}

/** 决定是否接管某个媒体元素；返回 true 表示已摘走 src 等待加载 */
function maybeDefer(el: Media, recheck = false): boolean {
  if (el.hasAttribute(LAZY_ATTR)) return false;
  // near / deferred 已有结论；pending 要复查（之前量到 0×0，可能后来有尺寸了）。
  // recheck=true 是全局兜底扫描：布局已稳定，允许推翻 early 阶段的结论。
  if (!recheck && marked(el)) return false;
  if (recheck && marked(el) === 'pending') ro?.unobserve(el);

  const src = el.getAttribute('src');
  if (!src || src.startsWith('data:')) return false;

  const rect = el.getBoundingClientRect();

  // 布局还没稳定（宽高都是 0）：display:none 容器、刚插入未排版、无限滚动新卡片。
  // 必须最先判，且必须在「已加载完成」与 nearViewport 之前：
  //   1. nearViewport 对全零矩形恒为真（0 > -400 && 0 < 1200），会误判成「在视口内」
  //   2. 缓存命中的图插入时可能立刻 complete，若先判「已加载完成」也会直接放行
  // 两者都会让这个节点永久逃过接管。
  if (rect.width === 0 && rect.height === 0) {
    mark(el, 'pending');
    getResizeObserver()?.observe(el);
    return false;
  }

  // 已加载完成：流量已经付过，再摘下来只会闪白。
  // 注意同时把状态定死成 near，否则从 pending 复查过来的会残留 pending，
  // 让 ResizeObserver 反复回调。
  //
  // 已完成判定的节点由全局兜底扫描带着更准的布局重新走一遍，
  // 所以在全局扫描时允许复查（参数 recheck）；被 IO 观察着的节点不复查，
  // 否则会把排队中的 src 提前挂回去。
  if (!recheck) {
    if (el.tagName === 'IMG') {
      const img = el as HTMLImageElement;
      if (img.complete && img.naturalWidth > 0) {
        mark(el, 'near');
        return false;
      }
    } else if ((el as HTMLVideoElement).readyState > 0) {
      mark(el, 'near');
      return false;
    }
  }

  // 小图标 / 头像 / 角标：接管收益小于闪烁风险
  if (rect.width <= 64 && rect.height <= 64) {
    mark(el, 'small');
    return false;
  }

  // 已在视口附近：正常加载
  if (nearViewport(rect)) {
    mark(el, 'near');
    return false;
  }

  // 冻结占位尺寸，避免摘 src 后塌成 0 高导致整页跳动。
  // 只对「有真实高度」的元素动手：高度来自自动比例的图（如 max-h 限制、
  // 未设 height 的流式图）在加载前高度本身就是 0，
  // 写死 height=0 会让整块永久塌陷——比不加懒加载更糟。
  // 注意：这里完全不碰 React 管理的属性（src / className）。
  // 早期版本给 img 加过 width/height 属性，React 在重渲染时会把
  // 「服务端没有、客户端有」的属性判为水合不一致并整段告警，
  // 所以尺寸只写在 style 上——style 是元素自身的原子修改，不参与 diff。
  if (el.tagName === 'IMG') {
    const img = el as HTMLImageElement;
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    if (h < 1 || w < 1) {
      // 量不到高度：保持原样交给浏览器（有 loading=lazy 兜底），不动 src
      mark(el, 'near');
      return false;
    }
    // CSS aspect-ratio 足够在摘 src 后维持盒子高度，且不会触发水合校验
    if (!img.style.aspectRatio) img.style.aspectRatio = `${w} / ${h}`;
  }

  el.setAttribute(LAZY_ATTR, src);
  el.removeAttribute('src');
  mark(el, 'deferred');
  const ob = getObserver();
  if (ob) ob.observe(el);
  else reveal(el); // 没 IO 就立刻加载，绝不留白
  return true;
}

/** 扫描容器下所有媒体（幂等，可重复调用）；recheck 用于布局稳定后的兜底复判 */
function scan(root: ParentNode, recheck = false) {
  root.querySelectorAll<Media>('img, video').forEach((el) => { maybeDefer(el, recheck); });
}

/**
 * 处理一批刚插入的节点。必须在节点进入 DOM 的同一轮里跑完，
 * 否则浏览器已经发起了图片请求，拦截就失去意义。
 */
function scanNodes(nodes: Iterable<Node>) {
  for (const node of nodes) {
    if (node.nodeType !== 1) continue;
    const el = node as HTMLElement;
    if (el.tagName === 'IMG' || el.tagName === 'VIDEO') maybeDefer(el as Media);
    if (el.childElementCount) scan(el);
  }
}

/**
 * 富文本容器：正文图片一律接管，内嵌 iframe 延迟挂载。
 * React 重新渲染 innerHTML 后需重新调用。
 */
export function lazyify(root: HTMLElement | null) {
  if (!root) return;
  scan(root);
  root.querySelectorAll<HTMLIFrameElement>('iframe').forEach((frame) => {
    if (marked(frame)) return;
    const src = frame.getAttribute('src');
    if (!src) return;
    if (nearViewport(frame.getBoundingClientRect())) {
      mark(frame, 'near');
      return;
    }
    frame.setAttribute(LAZY_ATTR, src);
    frame.removeAttribute('src');
    mark(frame, 'deferred');
    const ob = getObserver();
    if (ob) ob.observe(frame);
    else reveal(frame as unknown as Media);
  });
}

/**
 * 启动全局观察：首屏扫描 + DOM 变化增量扫描（无限滚动 / 切 tab / 弹窗）。
 * 返回清理函数。
 */
export function startLazyMedia() {
  if (typeof window === 'undefined') return () => {};
  if (started) return () => {};
  if (!getObserver()) return () => {}; // 老浏览器：交给原生行为
  started = true;

  const run = () => scan(document.body);
  // 兜底复判：允许推翻 early 阶段「因尺寸为 0 而放行」的结论
  const recheck = () => scan(document.body, true);

  // 1. 先接管已在文档里的节点（SSR 首屏）。
  //    这一步发生在 React 水合之前，DOM 结构是稳定的，
  //    但 Tailwind 样式即使已在 <head> 里，卡片网格也尚未排版，
  //    所以「量不到尺寸」几乎是普遍现象——不能因此就放行。
  run();

  // 2. 新增节点：在 MutationObserver 回调里同步处理，
  //    MutationObserver 在渲染/网络发起前触发，此时摘 src 能真正拦住请求
  const mo = new MutationObserver((records) => {
    for (const record of records) {
      if (record.addedNodes.length) scanNodes(record.addedNodes);
    }
  });
  mo.observe(document.body, { childList: true, subtree: true });

  // 3. 兜底全量扫描：布局稳定后（字体、图片撑高、流式渲染补全）定位才准，
  //    对前面因尺寸为 0 被跳过的节点再判一次。
  //    多次触发是因为首次 rAF 时网络字体/首屏图片可能还没撑开容器。
  const raf = window.requestAnimationFrame(() => {
    recheck();
    window.setTimeout(recheck, 120);
    window.setTimeout(recheck, 400);
    window.setTimeout(recheck, 1200);
  });

  return () => {
    window.cancelAnimationFrame(raf);
    mo.disconnect();
    io?.disconnect();
    io = null;
    ro?.disconnect();
    ro = null;
    started = false;
  };
}

/** 调试用：当前还有多少媒体在排队等视口 */
export function pendingCount() {
  if (typeof document === 'undefined') return 0;
  return document.querySelectorAll(`[${LAZY_ATTR}]`).length;
}
