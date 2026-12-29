/**
 * 语言清单与别名表（纯数据，不依赖 highlight.js）
 *
 * 单独拆出来的原因：`rich-content` 需要在渲染时就算出代码块的语言标签，
 * 如果那个函数依赖 hljs，整个 highlight.js（含语言定义）就会被打进
 * 首页的依赖链（work-modal → rich-content），首页凭空多 65KB gzip。
 * 这里只放几 KB 的字符串表，hljs 本体交给 `highlight.ts` 动态 import。
 */

/** 已注册的语言（与 highlight.ts 里 registerLanguage 的列表保持一致） */
export const LANGS = [
  'bash', 'c', 'cpp', 'csharp', 'css', 'diff', 'dockerfile', 'go', 'ini', 'java',
  'javascript', 'json', 'kotlin', 'less', 'lua', 'markdown', 'nginx', 'php',
  'plaintext', 'powershell', 'python', 'rust', 'scss', 'shell', 'sql', 'swift',
  'typescript', 'xml', 'yaml',
] as const;

export type Lang = (typeof LANGS)[number];

const KNOWN = new Set<string>(LANGS);

/**
 * 语言显示名（编辑器选语言时用）。
 * 没列到的回退成注册名本身，不会出现空白选项。
 */
export const LANG_LABELS: Record<string, string> = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  python: 'Python',
  java: 'Java',
  go: 'Go',
  rust: 'Rust',
  c: 'C',
  cpp: 'C++',
  csharp: 'C#',
  php: 'PHP',
  swift: 'Swift',
  kotlin: 'Kotlin',
  bash: 'Shell / Bash',
  shell: 'Shell',
  powershell: 'PowerShell',
  sql: 'SQL',
  json: 'JSON',
  yaml: 'YAML',
  xml: 'HTML / XML',
  css: 'CSS',
  scss: 'SCSS',
  less: 'Less',
  markdown: 'Markdown',
  dockerfile: 'Dockerfile',
  nginx: 'Nginx',
  diff: 'Diff',
  lua: 'Lua',
  ini: 'INI / TOML',
  plaintext: '纯文本',
};

/** 编辑器里优先展示的语言（排在下拉最前面，避免常用语言被压在滚动区外） */
export const COMMON_LANGS: Lang[] = [
  'javascript', 'typescript', 'python', 'java', 'go', 'rust',
  'bash', 'powershell', 'sql', 'json', 'yaml', 'xml',
  'css', 'php', 'c', 'cpp', 'csharp', 'plaintext',
];

/**
 * 编辑器下拉的完整语言列表 = 常用语言在前 + 其余注册语言在后。
 *
 * 之前这里只列了 COMMON_LANGS，结果 Kotlin / Swift / Dockerfile / Markdown / Nginx
 * 等 11 种语言在正文里能被高亮（LANGS 里有、hljs 也注册了），编辑器里却选不到 ——
 * 用户只能手写 HTML 才能标出来。下拉本身是滚动的，一次列全没有代价。
 */
export const EDITOR_LANGS: Lang[] = [
  ...COMMON_LANGS,
  ...LANGS.filter((l) => !COMMON_LANGS.includes(l)),
];

/**
 * 语言别名 → 注册名。写代码的人习惯用的缩写都收进来，
 * 避免 `language-ts` 这种认不出。
 * 值为 '' 表示「明确不高亮」（纯文本 / 未知）。
 */
export const ALIASES: Record<string, string> = {
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript', node: 'javascript',
  ts: 'typescript', tsx: 'typescript',
  py: 'python', python3: 'python',
  sh: 'bash', zsh: 'bash', console: 'bash', terminal: 'bash',
  ps: 'powershell', ps1: 'powershell', pwsh: 'powershell',
  yml: 'yaml',
  html: 'xml', htm: 'xml', svg: 'xml', vue: 'xml',
  jsonc: 'json', json5: 'json',
  golang: 'go',
  'c++': 'cpp', cc: 'cpp', hpp: 'cpp',
  'c#': 'csharp', cs: 'csharp',
  kt: 'kotlin', kts: 'kotlin',
  rs: 'rust',
  md: 'markdown',
  conf: 'ini', toml: 'ini', env: 'ini', properties: 'ini',
  docker: 'dockerfile', 'docker-compose': 'yaml', compose: 'yaml',
  text: '', txt: '', none: '', plain: 'plaintext',
  mysql: 'sql', postgres: 'sql', postgresql: 'sql', sqlite: 'sql',
};

/**
 * 归一语言名；返回 '' 表示不做高亮。
 *
 * 这里用静态 KNOWN 集合而不是 `hljs.getLanguage()`：
 * 后者要求语言已注册，而本函数在渲染标签阶段就会被调用，
 * 那个时机早于任何注册动作 —— 早期版本正是因此在没有 hljs 的情况下
 * 把 python / bash / sql / json / yaml 全判成「不支持」。
 */
export function resolveLang(raw: string): string {
  const key = raw.trim().toLowerCase().replace(/^language-/, '');
  if (!key) return '';
  const alias = ALIASES[key];
  if (alias !== undefined) return alias;
  return KNOWN.has(key) ? key : '';
}
