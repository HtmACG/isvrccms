const { SITE_URL, DB_HOST, DB_NAME, DB_USER, DB_PASSWORD, JWT_SECRET } = process.env;
if (!SITE_URL || !DB_HOST || !DB_NAME || !DB_USER || !DB_PASSWORD ||
    !JWT_SECRET || JWT_SECRET.length < 32 || /change.me|replace.me/i.test(JWT_SECRET)) {
  throw Error('请先配置 SITE_URL、数据库连接与独立 JWT_SECRET');
}
if (!['https:', 'http:'].includes(new URL(SITE_URL).protocol)) throw Error('SITE_URL 格式错误');
process.env.NODE_ENV = 'production';
process.env.CMS_PANEL = '1';
const manifest = require('../.next/routes-manifest.json');
process.env.CMS_ACTIVE_PATHS = JSON.stringify(Object.fromEntries(
  manifest.rewrites.afterFiles.filter(rule => !rule.source.includes(':')).map(rule => [rule.destination, rule.source])
));
require('./server-wrap.cjs');
