'use client';
import * as React from 'react';
import { useSite } from '@/components/site-provider';

/**
 * 页头 / 页脚自定义代码注入（后台「系统设置 → 自定义代码」）。
 *
 * 为什么放在客户端而不是直接服务端输出：
 * 1. 前台页面全是 `'use client'` 的静态壳，数据统一由 `/api/common/init` 拉取。
 *    在根 layout 里读 settings 会把整站拖成动态渲染，代价太大。
 * 2. `<head>` 能放的标签是封闭集合（meta/link/style/script/base/title），
 *    服务端拿到一段任意 HTML 没法原样塞进去 —— 放进 <head> 会被浏览器纠正，
 *    放进 <body> 又会让 meta 失效。用 DOM API 逐个 append，浏览器按标签语义正确处理。
 *
 * 关键坑：`innerHTML` / `appendChild(模板节点)` 插入的 `<script>` **不会执行**，
 * 必须新建一个 script 元素把属性和文本拷过去，浏览器才会跑它。这里统一重建。
 *
 * 幂等：`APPLIED` 是模块级的，跨客户端导航不会重复执行统计脚本（重复执行会双计）。
 * 代码被管理员改过（字符串变化）才重新注入，注入前先摘掉上一版节点。
 */

const ATTR = 'data-isvrc-custom';
const APPLIED = new Map<Slot, string>();

type Slot = 'head' | 'footer';

/** 把 HTML 解析成节点，其中 script 重建以便执行 */
function buildNodes(html: string): Node[] {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const out: Node[] = [];
  tpl.content.childNodes.forEach((node) => {
    if (node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName === 'SCRIPT') {
      const src = node as HTMLScriptElement;
      const script = document.createElement('script');
      for (const attr of Array.from(src.attributes)) script.setAttribute(attr.name, attr.value);
      script.text = src.text;
      out.push(script);
    } else {
      out.push(node.cloneNode(true));
    }
  });
  return out;
}

function apply(slot: Slot, html: string) {
  if (APPLIED.get(slot) === html) return;
  APPLIED.set(slot, html);

  const target = slot === 'head' ? document.head : document.body;
  // 先摘掉上一版，避免改代码后新旧两份同时存在
  target.querySelectorAll(`[${ATTR}="${slot}"]`).forEach((node) => node.remove());
  if (!html.trim()) return;

  for (const node of buildNodes(html)) {
    if (node.nodeType === Node.ELEMENT_NODE) (node as Element).setAttribute(ATTR, slot);
    target.appendChild(node);
  }
}

export function CustomCode() {
  const site = useSite();
  const code = site?.customCode;
  const head = code?.enable ? code.head : '';
  const footer = code?.enable ? code.footer : '';

  React.useEffect(() => {
    apply('head', head);
  }, [head]);

  React.useEffect(() => {
    apply('footer', footer);
  }, [footer]);

  return null;
}
