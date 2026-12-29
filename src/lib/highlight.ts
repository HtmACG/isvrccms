/**
 * 代码块语法高亮（客户端，按需加载）
 *
 * 关键设计：hljs 本体用**动态 import**。
 * `rich-content` 被 `work-modal` 引用，而 work-modal 会进首页依赖链；
 * 如果这里静态 import hljs，首页会白白多下 65KB gzip，哪怕首页一个代码块都没有。
 * 现在只有真正遇到带语言的代码块时才会去拉 `highlight-bundle`。
 *
 * 语言归一（normalizeLang）在 `highlight-langs.ts`，纯查表、零依赖，
 * 渲染语言标签时可以直接同步调用。
 *
 * 幂等性：每个 <code> 高亮后打上 data-hljs，重复调用直接跳过。
 * React 重新渲染 innerHTML（例如详情页切换内容）后需要重新调用。
 */
import { resolveLang } from './highlight-langs';

export const normalizeLang = resolveLang;

type Hljs = typeof import('highlight.js/lib/core')['default'];

let hljsPromise: Promise<Hljs> | null = null;

/** 加载 hljs 本体（含语言注册）；同一个页面只加载一次 */
function loadHljs(): Promise<Hljs> {
  if (!hljsPromise) {
    hljsPromise = import('./highlight-bundle').then((m) => m.default);
  }
  return hljsPromise;
}

/** 从一个 <code> 元素取语言：data-lang 优先，其次 class，最后看 pre 上的属性 */
function langOf(code: HTMLElement): string {
  const own = code.getAttribute('data-lang');
  if (own) return normalizeLang(own);
  const pre = code.closest('pre');
  const preAttr = pre?.getAttribute('data-lang') || pre?.getAttribute('data-language');
  if (preAttr) return normalizeLang(preAttr);
  const cls = code.className || '';
  const m = /(?:^|\s)(?:language|lang)-([\w+#.-]+)/i.exec(cls);
  if (m) return normalizeLang(m[1]);
  // 有的编辑器只把语言写在 <pre class="brush: js">
  const brush = /brush:\s*([\w+#.-]+)/i.exec(pre?.className || '');
  if (brush) return normalizeLang(brush[1]);
  return '';
}

/**
 * 高亮容器内所有未处理的代码块（异步，首次调用会加载 hljs）。
 * 没标语言的代码块保持原样——不做自动猜测，猜错比不高亮更难看。
 */
export async function highlightCodes(root: ParentNode | null | undefined) {
  if (!root) return;

  // 先收集待处理的块；一个都没有就完全不加载 hljs
  const targets: Array<{ code: HTMLElement; lang: string }> = [];
  root.querySelectorAll<HTMLElement>('pre > code').forEach((code) => {
    if (code.hasAttribute('data-hljs')) return;
    const lang = langOf(code);
    code.setAttribute('data-hljs', '1');
    if (lang) targets.push({ code, lang });
  });
  if (!targets.length) return;

  let hljs: Hljs;
  try {
    hljs = await loadHljs();
  } catch {
    // 加载失败（离线、chunk 404）：去掉标记，保持纯文本，允许下次重试
    for (const { code } of targets) code.removeAttribute('data-hljs');
    hljsPromise = null;
    return;
  }

  for (const { code, lang } of targets) {
    // 等待期间可能已被 React 移除（切换内容）
    if (!code.isConnected) continue;
    const src = code.textContent || '';
    if (!src.trim()) continue;
    try {
      code.innerHTML = hljs.highlight(src, { language: lang, ignoreIllegals: true }).value;
      code.classList.add('hljs');
      code.setAttribute('data-lang', lang);
    } catch {
      // 语言插件内部异常时退回纯文本，绝不让整块正文挂掉
      code.textContent = src;
    }
  }
}
