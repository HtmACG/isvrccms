// Check the staged tree, including screenshots absent from a sparse checkout.
import { execFileSync } from 'node:child_process';
import path from 'node:path/posix';
const git = (...args) => execFileSync('git',args,{encoding:'utf8'});
const files = new Set(git('ls-files','-z').split('\0').filter(Boolean));
const targets = new Set(files);
for (const file of files) {
  for (let dir=path.dirname(file); dir!=='.'; dir=path.dirname(dir)) targets.add(dir);
}
let count=0;
for (const file of files) {
  if (file!=='README.md' && !/^docs\/.*\.md$/.test(file)) continue;
  if (file.startsWith('docs/') && file!=='docs/README.md' &&
      (!/^docs\/(operations|testing|plans|features|archive|releases)\//.test(file) ||
       (/^v\d/.test(path.basename(file)) !== file.startsWith('docs/releases/')))) {
    throw new Error('检查文档分类 '+file);
  }
  const md=git('show',':'+file).replace(/\x60\x60\x60[^]*?\x60\x60\x60|\x60[^\x60\n]*\x60/g,'');
  for (const [,url] of md.matchAll(/(?:\]\(|(?:src|href)=")([^)"\s]+)/g)) {
    if (/^(?:[a-z]+:|#|\/)/i.test(url)) continue;
    const dest=path.join(path.dirname(file),decodeURIComponent(url.split(/[?#]/)[0])).replace(/\/$/,'');
    if (!targets.has(dest)) { console.error(file, url); process.exitCode=1; }
    count++;
  }
}
console.log('已核对本地链接',count);
