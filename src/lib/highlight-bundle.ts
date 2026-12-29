/**
 * highlight.js 本体 + 语言注册（只在需要高亮时被动态加载）
 *
 * 为什么单独成文件：
 *   1. `import('highlight.js/lib/languages/${name}')` 这种模板动态 import
 *      打包器无法静态分析，Turbopack 下会直接失败。
 *   2. 逐个 import 又会产生二十几个小 chunk，请求数爆炸。
 *   所以这里把语言全部静态引进来、在这里注册，外层只动态加载这一个模块 ——
 *   打包结果是一个独立 chunk，首页不碰它，详情页遇到代码块才拉。
 */
import hljs from 'highlight.js/lib/core';

import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import css from 'highlight.js/lib/languages/css';
import diff from 'highlight.js/lib/languages/diff';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import go from 'highlight.js/lib/languages/go';
import ini from 'highlight.js/lib/languages/ini';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import kotlin from 'highlight.js/lib/languages/kotlin';
import less from 'highlight.js/lib/languages/less';
import lua from 'highlight.js/lib/languages/lua';
import markdown from 'highlight.js/lib/languages/markdown';
import nginx from 'highlight.js/lib/languages/nginx';
import php from 'highlight.js/lib/languages/php';
import plaintext from 'highlight.js/lib/languages/plaintext';
import powershell from 'highlight.js/lib/languages/powershell';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import scss from 'highlight.js/lib/languages/scss';
import shell from 'highlight.js/lib/languages/shell';
import sql from 'highlight.js/lib/languages/sql';
import swift from 'highlight.js/lib/languages/swift';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';

const LANGS = {
  bash, c, cpp, csharp, css, diff, dockerfile, go, ini, java, javascript, json,
  kotlin, less, lua, markdown, nginx, php, plaintext, powershell, python, rust,
  scss, shell, sql, swift, typescript, xml, yaml,
};

for (const [name, def] of Object.entries(LANGS)) hljs.registerLanguage(name, def);
hljs.configure({ ignoreUnescapedHTML: true });

export default hljs;
