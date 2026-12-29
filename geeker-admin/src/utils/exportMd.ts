import dayjs from "dayjs";

/* 内容批量导出 Markdown：HTML 正文 → MD（浏览器 DOM 解析），多篇打包 ZIP（store 模式，无第三方依赖） */

const abs = (url: string) => (/^(https?:|data:)/i.test(url) ? url : url ? location.origin + url : "");

const inline = (node: Node): string => {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent || "").replace(/\s+/g, " ");
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const el = node as HTMLElement;
  const tag = el.tagName;
  if (tag === "BR") return "\n";
  if (tag === "IMG") return `![${el.getAttribute("alt") || ""}](${abs(el.getAttribute("src") || "")})`;
  if (tag === "IFRAME") return `[嵌入视频](${abs(el.getAttribute("src") || "")})`;
  if (tag === "SCRIPT" || tag === "STYLE") return "";
  const kids = Array.from(el.childNodes).map(inline).join("");
  switch (tag) {
    case "STRONG":
    case "B":
      return kids.trim() ? `**${kids}**` : "";
    case "EM":
    case "I":
      return kids.trim() ? `*${kids}*` : "";
    case "S":
    case "STRIKE":
    case "DEL":
      return kids.trim() ? `~~${kids}~~` : "";
    case "CODE":
      return kids ? `\`${kids}\`` : "";
    case "A": {
      const href = el.getAttribute("href") || "";
      return href ? `[${kids || href}](${abs(href)})` : kids;
    }
    default:
      return kids;
  }
};

const inlineKids = (el: HTMLElement) => Array.from(el.childNodes).map(inline).join("");
const isBlockTag = (tag: string) => /^(P|DIV|H[1-6]|BLOCKQUOTE|UL|OL|PRE|TABLE|HR|FIGURE|SECTION|ARTICLE)$/.test(tag);

const block = (el: HTMLElement): string => {
  const tag = el.tagName;
  // 图片 / 嵌入视频可能直接挂在正文根下（编辑器 insertHTML 不包 p），按独立块输出
  if (tag === "IMG" || tag === "IFRAME") return `${inline(el)}\n\n`;
  if (tag === "HR") return "---\n\n";
  if (tag === "PRE") {
    const code = el.querySelector("code");
    const lang = /language-([\w-]+)/.exec(code?.className || "")?.[1] || "";
    const text = (code || el).textContent || "";
    return `\`\`\`${lang}\n${text.replace(/\n$/, "")}\n\`\`\`\n\n`;
  }
  if (/^H[1-6]$/.test(tag)) return `${"#".repeat(Number(tag[1]))} ${inlineKids(el).trim()}\n\n`;
  if (tag === "BLOCKQUOTE") {
    const inner = blocks(el).trim();
    return inner ? `${inner.split("\n").map(l => `> ${l}`).join("\n")}\n\n` : "";
  }
  if (tag === "UL" || tag === "OL") {
    let i = 1;
    const out: string[] = [];
    for (const li of Array.from(el.children)) {
      if (li.tagName !== "LI") continue;
      const marker = tag === "UL" ? "- " : `${i++}. `;
      const nested: string[] = [];
      const parts: string[] = [];
      for (const child of Array.from(li.childNodes)) {
        if (child.nodeType === Node.ELEMENT_NODE && /^(UL|OL)$/.test((child as HTMLElement).tagName)) nested.push(block(child as HTMLElement).trimEnd());
        else parts.push(inline(child));
      }
      let line = marker + parts.join("").trim();
      for (const n of nested) line += "\n" + n.split("\n").map(l => `  ${l}`).join("\n");
      out.push(line);
    }
    return out.length ? `${out.join("\n")}\n\n` : "";
  }
  if (tag === "TABLE") {
    const rows = Array.from(el.querySelectorAll("tr"));
    if (!rows.length) return "";
    const matrix = rows.map(tr => Array.from(tr.children).map(td => inlineKids(td as HTMLElement).trim().replace(/\|/g, "\\|").replace(/\n/g, " ")));
    const head = matrix[0];
    return ["| " + head.join(" | ") + " |", "| " + head.map(() => "---").join(" | ") + " |", ...matrix.slice(1).map(r => "| " + r.join(" | ") + " |")].join("\n") + "\n\n";
  }
  if (isBlockTag(tag)) {
    if (Array.from(el.children).some(c => isBlockTag(c.tagName))) return blocks(el);
    const text = inlineKids(el).trim();
    return text ? `${text}\n\n` : "";
  }
  return blocks(el);
};

const blocks = (el: Node): string =>
  Array.from(el.childNodes)
    .map(n => {
      if (n.nodeType === Node.TEXT_NODE) return (n.textContent || "").trim() ? `${(n.textContent || "").trim()}\n\n` : "";
      if (n.nodeType === Node.ELEMENT_NODE) return block(n as HTMLElement);
      return "";
    })
    .join("");

export const htmlToMarkdown = (html: string): string => {
  if (!html) return "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  return blocks(doc.body).replace(/\n{3,}/g, "\n\n").trim();
};

const TYPE_LABEL: Record<string, string> = { post: "帖子", work: "图文", article: "文章", video: "视频" };

const toMd = (row: any): string => {
  const title = row.title || "(无标题)";
  const meta = [
    `作者: ${row.author?.nickname || "-"}`,
    `类型: ${TYPE_LABEL[row.type] || row.type}`,
    `发布: ${row.created_at ? dayjs(row.created_at).format("YYYY-MM-DD HH:mm") : "-"}`
  ];
  if (row.tags?.length) meta.push(`标签: ${row.tags.map((t: any) => t.name).join(", ")}`);
  let body = htmlToMarkdown(row.content || "");
  if (row.type === "work" && row.images?.length) body += `${body ? "\n" : ""}${row.images.map((u: string) => `![](${abs(u)})`).join("\n\n")}\n`;
  if (row.type === "video" && row.video_url) body += `\n[视频文件](${abs(row.video_url)})\n`;
  return `# ${title}\n\n> ${meta.join(" · ")}\n\n${body}`.trim() + "\n";
};

/* ---- ZIP（store 不压缩，UTF-8 文件名） ---- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (b: Uint8Array) => {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

const zipStore = (files: { name: string; data: Uint8Array }[]): Blob => {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const f of files) {
    const nameB = enc.encode(f.name);
    const crc = crc32(f.data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true);
    lh.setUint16(4, 20, true);
    lh.setUint16(6, 0x0800, true);
    lh.setUint16(8, 0, true);
    lh.setUint16(10, dosTime, true);
    lh.setUint16(12, dosDate, true);
    lh.setUint32(14, crc, true);
    lh.setUint32(18, f.data.length, true);
    lh.setUint32(22, f.data.length, true);
    lh.setUint16(26, nameB.length, true);
    lh.setUint16(28, 0, true);
    chunks.push(new Uint8Array(lh.buffer), nameB, f.data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true);
    ch.setUint16(4, 20, true);
    ch.setUint16(6, 20, true);
    ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, 0, true);
    ch.setUint16(12, dosTime, true);
    ch.setUint16(14, dosDate, true);
    ch.setUint32(16, crc, true);
    ch.setUint32(20, f.data.length, true);
    ch.setUint32(24, f.data.length, true);
    ch.setUint16(28, nameB.length, true);
    ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), nameB);
    offset += 30 + nameB.length + f.data.length;
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...chunks, ...central, new Uint8Array(end.buffer)] as BlobPart[], { type: "application/zip" });
};

const download = (blob: Blob, name: string) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};

/** 勾选的内容导出 MD：单篇直接 .md，多篇打包 .zip */
export const exportContentsMd = (rows: any[]) => {
  const used = new Set<string>();
  const files = rows.map(r => {
    const base = (r.title || "无标题").replace(/[\\/:*?"<>|\r\n]/g, "_").trim().slice(0, 60) || "无标题";
    let name = `${base}.md`;
    while (used.has(name)) name = `${base}-${r.id}.md`;
    used.add(name);
    return { name, data: new TextEncoder().encode(toMd(r)) };
  });
  if (files.length === 1) download(new Blob([files[0].data] as BlobPart[], { type: "text/markdown" }), files[0].name);
  else download(zipStore(files), `articles-md-${dayjs().format("YYYYMMDD-HHmm")}.zip`);
  return files.length;
};