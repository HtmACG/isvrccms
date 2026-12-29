/**
 * 前台字体设置
 *
 * 只管理「字体族栈（font stack）」，不引入外部字体文件。
 * 原因：中文字体动辄 5~15MB，走外链（Google Fonts）在国内基本不可用，
 * 自托管又会让首屏多几百 KB。系统已装的字体（微软雅黑 / 宋体 / 黑体 / 等线…）
 * 覆盖了绝大多数场景，选栈即可。
 *
 * 英文 / 数字字体与中文字体分开配：
 * 中文字体栈里通常也带英文回退，但管理员常想「英文用 Georgia、中文用宋体」这种组合，
 * 拆开配更直观 —— 最终拼成 `${latin} + ${cjk} + 系统兜底` 一条栈。
 */

export type FontKey =
  | 'system'
  | 'yahei'
  | 'deng'
  | 'simhei'
  | 'simsun'
  | 'kaiti'
  | 'fangsong'
  | 'inter'
  | 'georgia'
  | 'times'
  | 'verdana'
  | 'arial'
  | 'consolas'
  | 'courier'
  | 'monaco'
  | 'custom';

export interface FontPreset {
  key: FontKey;
  label: string;
  /** 该字体族的 CSS 写法（不含通用兜底） */
  stack: string;
  /** 分组：中文 / 西文 / 其他 */
  group: 'cjk' | 'latin' | 'misc';
  note?: string;
}

/** 中文字体：覆盖 Windows / macOS 常见字体，找不到时自动回退到下一个 */
export const CJK_FONTS: FontPreset[] = [
  { key: 'system', label: '系统默认', group: 'cjk', stack: "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Source Han Sans SC', 'Noto Sans CJK SC'" },
  { key: 'yahei', label: '微软雅黑', group: 'cjk', stack: "'Microsoft YaHei', 'PingFang SC', 'Hiragino Sans GB'" },
  { key: 'deng', label: '等线', group: 'cjk', stack: "'DengXian', 'Microsoft YaHei', 'PingFang SC'", note: '比雅黑更细，正文密度更高' },
  { key: 'simhei', label: '黑体', group: 'cjk', stack: "'SimHei', 'Heiti SC', 'Microsoft YaHei'" },
  { key: 'simsun', label: '宋体', group: 'cjk', stack: "'SimSun', 'Songti SC', 'Noto Serif CJK SC', serif", note: '衬线，长文阅读更有书卷气' },
  { key: 'kaiti', label: '楷体', group: 'cjk', stack: "'KaiTi', 'STKaiti', 'Kaiti SC', serif", note: '手写感，适合文艺向站点' },
  { key: 'fangsong', label: '仿宋', group: 'cjk', stack: "'FangSong', 'STFangsong', 'FangSong_GB2312', serif" },
  { key: 'custom', label: '自定义', group: 'cjk', stack: '', note: '填 CSS font-family 片段，例如 "LXGW WenKai", sans-serif' },
];

/** 西文字体：影响英文、数字、标点 */
export const LATIN_FONTS: FontPreset[] = [
  { key: 'inter', label: 'Inter（默认）', group: 'latin', stack: "'Inter', -apple-system, BlinkMacSystemFont" },
  { key: 'system', label: '系统无衬线', group: 'latin', stack: '-apple-system, BlinkMacSystemFont, "Segoe UI"' },
  { key: 'georgia', label: 'Georgia', group: 'latin', stack: 'Georgia, "Times New Roman"' },
  { key: 'times', label: 'Times', group: 'latin', stack: '"Times New Roman", Times' },
  { key: 'verdana', label: 'Verdana', group: 'latin', stack: 'Verdana, Geneva' },
  { key: 'arial', label: 'Arial', group: 'latin', stack: 'Arial, Helvetica' },
  { key: 'consolas', label: 'Consolas（等宽）', group: 'latin', stack: '"Consolas", "SFMono-Regular", Menlo' },
];

export const CODE_FONTS: FontPreset[] = [
  { key: 'system', label: 'SFMono / Consolas（默认）', group: 'misc', stack: "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace" },
  { key: 'consolas', label: 'Consolas', group: 'misc', stack: "'Consolas', 'Courier New', monospace" },
  { key: 'courier', label: 'Courier New', group: 'misc', stack: "'Courier New', Courier, monospace" },
  { key: 'monaco', label: 'Monaco / Menlo', group: 'misc', stack: "Monaco, Menlo, Consolas, monospace" },
];

const ALL: FontPreset[] = [...CJK_FONTS, ...LATIN_FONTS, ...CODE_FONTS];

export function findFont(key: unknown): FontPreset | null {
  if (typeof key !== 'string') return null;
  return ALL.find((f) => f.key === key) || null;
}

/** 通用兜底：不管前面选了什么，最后一定落到 sans-serif / serif / monospace 之一 */
const FALLBACK = { sans: 'ui-sans-serif, system-ui, sans-serif', serif: 'ui-serif, Georgia, serif', mono: 'ui-monospace, monospace' };

/**
 * 把自定义字体串洗一遍。
 *
 * 这是要直接拼进 CSS 的值，虽然走的是 `style.setProperty`（不会被 HTML 注入），
 * 但乱填会让整条 font-family 失效 —— 所以只放行「字体名 + 逗号 + 通用族」，
 * 去掉分号 / 花括号 / 引号嵌套等可能破坏规则的东西。
 */
export function sanitizeFontStack(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const v = raw.trim().slice(0, 200);
  if (!v) return '';
  // 只保留字母 数字 空格 逗号 连字符 下划线 引号 和单个点（如 .SFNS）
  const cleaned = v.replace(/[^\w\s,'"\-.]/g, '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  // 至少得像个字体名：不能只有逗号
  if (!/[a-zA-Z\u4e00-\u9fa5]/.test(cleaned)) return '';
  // 引号必须成对，且不能为空串 —— `" body` 这种残缺片段拼进 font-family 会让整条规则失效
  const quotes = (cleaned.match(/"/g) || []).length;
  if (quotes % 2 !== 0) return '';
  // 去掉引号后为空说明只有引号没有内容
  if (!/[a-zA-Z\u4e00-\u9fa5]/.test(cleaned.replace(/["',]/g, ' '))) return '';
  // 每个逗号分隔项都要有实际字体名
  const parts = cleaned.split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
  if (!parts.length || parts.some((p) => !/[a-zA-Z\u4e00-\u9fa5]/.test(p))) return '';
  return cleaned;
}

export interface FontSettingsInput {
  /** 中文字体 key */
  cjk?: string;
  /** 西文字体 key */
  latin?: string;
  /** 代码字体 key */
  code?: string;
  /** 中文字体自定义串（cjk === 'custom' 时生效） */
  cjkCustom?: string;
  /** 正文字号（px），0 表示不覆盖 */
  size?: unknown;
  /** 全局字号缩放百分比，100 表示不缩放 */
  scale?: unknown;
  /** 行高倍数，0 表示不覆盖 */
  lineHeight?: unknown;
  /** 是否启用「标题用衬线」 */
  headingSerif?: unknown;
}

export interface ResolvedFont {
  /** 正文完整 font-family 值 */
  body: string;
  /** 等宽字体完整值 */
  mono: string;
  /** 标题字体（未启用标题衬线时与正文相同） */
  heading: string;
  fontSize: number | null;
  scale: number;
  lineHeight: number | null;
  headingSerif: boolean;
}

/**
 * 把后台存的几个 key 解析成可直接写进 CSS 的完整值。
 *
 * 设计原则：任何一项解析不出来就回落到默认，绝不产出半条坏 CSS。
 */
export function resolveFont(input: FontSettingsInput): ResolvedFont {
  const pick = (list: FontPreset[], key: unknown, fallbackKey: string) => {
    const hit = list.find((f) => f.key === key);
    if (hit && hit.key !== 'custom') return hit.stack;
    const fallback = list.find((f) => f.key === fallbackKey) || list[0];
    return fallback.stack;
  };

  const cjkKey = typeof input.cjk === 'string' ? input.cjk : 'system';
  let cjkStack = pick(CJK_FONTS, cjkKey, 'system');
  if (cjkKey === 'custom') {
    const custom = sanitizeFontStack(input.cjkCustom);
    if (custom) cjkStack = custom;
  }

  const latinStack = pick(LATIN_FONTS, input.latin, 'inter');
  const codeStack = pick(CODE_FONTS, input.code, 'system');

  // 中文栈里已经存在的通用族（serif / sans-serif）要提到最后，否则它会把西文字体挡在前面
  const cjkIsSerif = /serif\s*$/.test(cjkStack) && !/sans-serif\s*$/.test(cjkStack);
  const fallback = cjkIsSerif ? FALLBACK.serif : FALLBACK.sans;

  const body = `${latinStack}, ${cjkStack.replace(/,\s*(ui-)?(serif|sans-serif)\s*$/, '')}, ${fallback}`;
  const headingSerif = truthyFlag(input.headingSerif);

  // 标题衬线：中文切成宋体 + 西文切成 Georgia，正文不受影响
  const heading = headingSerif
    ? `${latinStack.replace(/'Inter',\s*/, "'Georgia', ")}, 'Source Han Serif SC', 'Songti SC', 'SimSun', ${FALLBACK.serif}`
    : body;

  // 字号 / 行高：0 = 不覆盖（用 CSS 默认）；缩放没有「不覆盖」语义，0 视为非法回落到 100
  const size = clampNumber(input.size, 12, 22, 0);
  const lineHeight = clampNumber(input.lineHeight, 1.2, 2.4, 0);
  const rawScale = Number(input.scale);
  const scale = input.scale === undefined || input.scale === null || input.scale === '' || !Number.isFinite(rawScale) || rawScale === 0
    ? 100
    : Math.min(150, Math.max(80, rawScale));

  return {
    body,
    // codeStack 自身已带 monospace 结尾，这里先剥掉再补标准兜底，避免出现两个 monospace
    mono: `${codeStack.replace(/,\s*monospace\s*$/, '')}, ${FALLBACK.mono}`,
    heading,
    fontSize: size > 0 ? size : null,
    scale,
    lineHeight: lineHeight > 0 ? lineHeight : null,
    headingSerif,
  };
}

function clampNumber(raw: unknown, min: number, max: number, fallbackValue: number): number {
  if (raw === undefined || raw === null || raw === '') return fallbackValue;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallbackValue;
  // 0 是「不覆盖」的哨兵值（字号 / 行高都这么约定），不能当成「低于最小值」抬到 min，
  // 否则默认配置会算出 12px 字号、1.2 行高 —— 站点凭空变小一号。
  if (n === 0) return 0;
  return Math.min(max, Math.max(min, n));
}

function truthyFlag(v: unknown): boolean {
  return ['1', 'true', 'yes', 'on', true].includes(v as any);
}
