// Check the staged tree, including screenshots absent from a sparse checkout.
import { execFileSync } from 'node:child_process';
import path from 'node:path/posix';
const git = (...args) => execFileSync('git',args,{encoding:'utf8'});
const files = new Set(git('ls-files','-z').split('\0').filter(Boolean));
const targets = new Set(files);
for (const file of files) {
  for (let dir=path.dirname(file); dir!=='.'; dir=path.dirname(dir)) targets.add(dir);
}
const documents = new Map();
let count=0;
for (const file of files) {
  if (file!=='README.md' && !/^docs\/.*\.md$/.test(file)) continue;
  if (file.startsWith('docs/') && file!=='docs/README.md' &&
      (!/^docs\/(operations|testing|plans|features|archive|releases)\//.test(file) ||
       (/^v\d/.test(path.basename(file)) !== file.startsWith('docs/releases/')))) {
    throw new Error('检查文档分类 '+file);
  }
  const source=git('show',':'+file);
  documents.set(file,source);
  const md=source.replace(/\x60\x60\x60[^]*?\x60\x60\x60|\x60[^\x60\n]*\x60/g,'');
  for (const [,url] of md.matchAll(/(?:\]\(|(?:src|href)=")([^)"\s]+)/g)) {
    if (/^(?:[a-z]+:|#|\/)/i.test(url)) continue;
    const dest=path.join(path.dirname(file),decodeURIComponent(url.split(/[?#]/)[0])).replace(/\/$/,'');
    if (!targets.has(dest)) { console.error(file, url); process.exitCode=1; }
    count++;
  }
}

// Check the release being staged, even when its commits span several versions.
function check(ok, message) {
  if (!ok) { console.error(message); process.exitCode=1; }
}
const version = JSON.parse(git('show',':package.json')).version;
const readme = documents.get('README.md') || '';
const comparisons = documents.get('docs/testing/ui-comparisons.md') || '';
const releases = [...documents.keys()].filter(f => /^docs\/releases\/v\d+\.\d+(?:\.\d+)?\.md$/.test(f));
check(releases.includes('docs/releases/v'+version+'.md'), '缺少版本说明 '+version);
check(readme.includes('**实测版本 '+version+'**'), 'README 实测版本与 package.json 不一致');
function embedded(md, src) {
  const visible = md.replace(/<details\b[^]*?<\/details>/gi,'').replace(/<!--[^]*?-->/g,'');
  return [...visible.matchAll(/!\[[^\]]*\]\(([^)]+)\)|<img\s[^>]*?src="([^"]+)"/g)]
    .some(m => (m[1] || m[2])===src);
}
for (const client of ['desktop','tablet','phone']) {
  check(embedded(readme,'docs/images/'+client+'.png'), 'README 缺少三端预览 '+client);
}
for (const file of releases) {
  check(readme.includes(']('+file+')'), 'README 缺少版本入口 '+file);
}
let pictures=0;
for (const file of files) {
  const match = file.match(/^docs\/images\/(v\d+\.\d+(?:\.\d+)?)\/.+\.(png|jpe?g|webp)$/i);
  if (!match) continue;
  const release = 'docs/releases/'+match[1]+'.md';
  check(embedded(documents.get(release) || '',path.relative('docs/releases',file)), '版本页未直接展示 '+file);
  check(comparisons.includes('](../releases/'+match[1]+'.md)'), '对比索引缺少 '+match[1]);
  pictures++;
}

// Route names are the inline code spans in the page and API columns.
const routes=new Set(), endpoints=new Set();
for (const row of (documents.get('docs/features/README.md') || '').split('\n')) {
  if (!row.startsWith('|')) continue;
  const [, ,pages='',api='']=row.split('|');
  for (const [,page] of pages.matchAll(/\x60([^\x60]+)\x60/g)) routes.add(page);
  for (const [,dir] of api.matchAll(/\x60([^\x60]+)\x60/g)) endpoints.add(dir);
}
for (const page of routes) {
  const file=page==='/admin/' ? 'public/admin/index.html' : path.join('src/app/(site)',page,'page.tsx');
  check(files.has(file),'功能路径中的页面不存在 '+page);
}
for (const dir of endpoints) check(targets.has('src/app/api/'+dir),'功能路径中的接口目录不存在 '+dir);
const modules=new Set([...endpoints].map(dir=>dir.split('/')[0]));
for (const file of files) {
  const page=file.match(/^src\/app\/\(site\)(.*)\/page\.tsx$/);
  if (page) check(routes.has(page[1] || '/'),'功能路径缺少页面 '+file);
  const api=file.match(/^src\/app\/api\/([^/]+)\/.*route\.ts$/);
  if (api) check(modules.has(api[1]),'功能路径缺少接口模块 '+api[1]);
}
console.log('已核对本地链接',count,'版本',releases.length,'对比图',pictures,'页面',routes.size,'接口模块',modules.size);
