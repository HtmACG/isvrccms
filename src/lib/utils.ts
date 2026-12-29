import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCount(n: number | null | undefined) {
  const v = Number(n || 0);
  if (v >= 10000) return `${(v / 10000).toFixed(1)}w`;
  if (v >= 1000) return `${(v / 1000).toFixed(1)}k`;
  return String(v);
}

export function timeAgo(input: string | Date | null | undefined) {
  if (!input) return '';
  const date = new Date(input);
  const diff = Date.now() - date.getTime();
  if (!Number.isFinite(diff) || diff < 0) return formatDate(input);
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}小时前`;
  if (diff < 30 * 86_400_000) return `${Math.floor(diff / 86_400_000)}天前`;
  return formatDate(input);
}

type DateInput = string | Date | null | undefined;
const pad = (n: number) => String(n).padStart(2, '0');

export function formatDate(input: DateInput) {
  if (!input) return '';
  // 生日等纯日期没有时区，不能因浏览器所在时区而退到前一天。
  const plain = typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input);
  const date = new Date(input);
  if (!Number.isFinite(date.getTime())) return '';
  if (plain) return date.toISOString().slice(0, 10) === input ? input : '';
  return [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

export function formatDateTime(input: DateInput) {
  const day = formatDate(input);
  if (!day || !input || input === day) return day;
  const date = new Date(input);
  return day + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

/** 复制文本：优先 Clipboard API，小程序 webview / 非安全上下文降级 execCommand */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch { return false; }
}

export function initials(name?: string | null) {
  const v = (name || '').trim();
  if (!v) return '?';
  return /[\u4e00-\u9fa5]/.test(v) ? v.slice(0, 2) : v.slice(0, 2).toUpperCase();
}