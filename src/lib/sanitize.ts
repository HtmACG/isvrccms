import sanitizeHtml from 'sanitize-html';

export function cleanHtml(value: unknown) {
  return sanitizeHtml(String(value ?? ''), {
    allowedTags: [
      'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'blockquote', 'ul', 'ol', 'li',
      'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre', 'code', 'a', 'img', 'figure', 'figcaption',
      'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr', 'span', 'div', 'video', 'source', 'iframe',
    ],
    allowedAttributes: {
      a: ['href', 'target', 'rel', 'title'],
      img: ['src', 'alt', 'title', 'width', 'height', 'loading'],
      video: ['src', 'poster', 'controls'],
      source: ['src', 'type'],
      code: ['class'],
      pre: ['class'],
      span: ['class'],
      div: ['class'],
      iframe: ['src', 'allowfullscreen', 'frameborder', 'scrolling', 'allow'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: { img: ['http', 'https'], video: ['http', 'https'], source: ['http', 'https'], iframe: ['https'] },
    transformTags: {
      a: (_tag, attrs) => ({
        tagName: 'a',
        attribs: {
          ...attrs,
          ...(String(attrs.href || '').startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {}),
        },
      }),
      // 仅允许 B 站官方播放器域名，其余 iframe 一律剥离
      iframe: (_tag, attrs): { tagName: string; attribs: Record<string, string> } => {
        const src = String(attrs.src || '');
        let host = '';
        let pathname = '';
        try { const u = new URL(src); host = u.hostname; pathname = u.pathname; } catch { host = ''; }
        const allowed = host === 'player.bilibili.com' || (host === 'www.bilibili.com' && pathname.startsWith('/blackboard/'));
        if (!allowed) return { tagName: 'span', attribs: {} };
        return {
          tagName: 'iframe',
          attribs: { src, allowfullscreen: 'true', frameborder: '0', scrolling: 'no', allow: 'fullscreen; encrypted-media' },
        };
      },
    },
  });
}

export function plain(value: unknown) {
  return sanitizeHtml(String(value ?? ''), { allowedTags: [], allowedAttributes: {} }).replace(/\s+/g, ' ').trim();
}

export function summaryFromHtml(html: string, max = 180) {
  const text = plain(html);
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

export function safeUrl(value: unknown) {
  const url = String(value ?? '').trim();
  if (!url) return null;
  if (url.startsWith('/') && !url.startsWith('//')) return url;
  if (/^https?:\/\//i.test(url)) return url;
  return null;
}

/** 站内跳转参数校验：拒绝协议相对（//evil.com）、反斜杠与控制字符绕过（如 /\t/evil.com） */
export function safeNext(value: unknown) {
  const s = String(value ?? '');
  if (!s || /[\u0000-\u001f\u007f\s]/.test(s)) return '/';
  if (!s.startsWith('/') || s.startsWith('//') || s.includes('\\')) return '/';
  try {
    const u = new URL(s, 'http://local');
    if (u.origin !== 'http://local' || !u.pathname.startsWith('/')) return '/';
    return `${u.pathname}${u.search}${u.hash}`;
  } catch {
    return '/';
  }
}

/** LIKE 通配符转义（防 %/_ 注入型性能滥用） */
export function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (m) => `\\${m}`);
}
