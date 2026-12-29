import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { one } from './db';
import { getSettings, truthy, numeric } from './settings';
import { ApiError, requestOrigin } from './http';
import { pickClientIp } from './ip-location';
import type { SessionUser } from './auth';

export const API_VERSION = '1.0.0';
export const API_SKILL_PATH = '/api/open/v1/skill';

const USER_COLUMNS = 'id, fur_id, username, nickname, avatar, role, admin_role_id, status, token_version';
const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-API-Token',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
};

export function generateApiToken() {
  return `isv_${randomBytes(24).toString('hex')}`;
}

export function apiCorsHeaders() {
  return CORS_HEADERS;
}

export function apiOptions() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

/* ---------------------------------- IP 白名单 ---------------------------------- */

function normalizeIp(raw: string | null | undefined) {
  let ip = String(raw || '').trim();
  if (!ip) return '';
  if (ip.startsWith('[')) ip = ip.slice(1, ip.indexOf(']'));
  else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ip)) ip = ip.split(':')[0];
  if (ip.toLowerCase().startsWith('::ffff:')) ip = ip.slice(7);
  return ip;
}

function ipv4ToLong(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n > 255) return null;
    value = (value * 256) + n;
  }
  return value;
}

export function requestIp(request: NextRequest) {
  // 与全站 clientIp 同口径：仅当 socket 对端在 TRUSTED_PROXY_CIDRS（默认回环）内才采信转发头，
  // 直连 / 非可信来源一律取运行时注入的 socket 真实 IP（防 XFF 伪造绕过 IP 白名单）
  const ip = pickClientIp((name) => request.headers.get(name), {
    trustProxy: process.env.TRUST_PROXY === '1',
    trustedProxies: process.env.TRUSTED_PROXY_CIDRS,
  });
  return ip === 'direct' ? '' : normalizeIp(ip);
}

export function parseIpWhitelist(raw: string | null | undefined) {
  return String(raw || '')
    .split(/\r?\n/)
    .flatMap((line) => line.split('#')[0].split(/[,，;；\s]+/))
    .map((item) => item.trim())
    .filter(Boolean);
}

/** 支持精确 IP、IPv4 CIDR 与通配符；空白名单 = 拒绝所有写操作（fail-closed，防令牌泄露后全网可写） */
export function isIpAllowed(ip: string, rawWhitelist: string | null | undefined) {
  const rules = parseIpWhitelist(rawWhitelist);
  if (!rules.length) return false;
  if (!ip) return false;
  const target = normalizeIp(ip);
  const targetLong = ipv4ToLong(target);
  for (const rule of rules) {
    if (rule === '*' || rule === '0.0.0.0/0' || rule === '::/0') return true;
    if (rule.includes('/')) {
      const [base, bitsRaw] = rule.split('/');
      const bits = Number(bitsRaw);
      const baseLong = ipv4ToLong(normalizeIp(base));
      if (baseLong === null || targetLong === null || !Number.isInteger(bits) || bits < 0 || bits > 32) continue;
      const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
      if ((targetLong & mask) >>> 0 === (baseLong & mask) >>> 0) return true;
      continue;
    }
    if (normalizeIp(rule) === target) return true;
  }
  return false;
}

/* ---------------------------------- 鉴权 ---------------------------------- */

function tokenEquals(given: string, expected: string) {
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

function bearerToken(request: NextRequest) {
  const header = request.headers.get('authorization') || '';
  if (header.toLowerCase().startsWith('bearer ')) return header.slice(7).trim();
  return (request.headers.get('x-api-token') || '').trim();
}

async function resolveApiUser(raw: string | undefined): Promise<SessionUser | null> {
  const uid = String(raw || '').trim();
  // fail-closed：解析不到配置的发布账号一律返回 null（上层 503），绝不 fallback 到超管，
  // 避免「昵称填错 / 账号被删」时令牌静默获得站长权限
  if (!uid) return null;
  const numeric = Number(uid);
  return one<SessionUser>(
    `SELECT ${USER_COLUMNS} FROM users WHERE fur_id=? OR id=? OR username=? LIMIT 1`,
    [Number.isFinite(numeric) ? numeric : 0, Number.isFinite(numeric) ? numeric : 0, uid],
  );
}

/** 开放 API 写操作鉴权：开关 → IP 白名单 → Token → 发布账号 */
export async function requireApiUser(request: NextRequest): Promise<SessionUser> {
  const settings = await getSettings();
  if (!truthy(settings.api_enable, false)) throw new ApiError(403, 'API 未启用，请先在后台开启', 'api_disabled');
  const ip = requestIp(request);
  if (!isIpAllowed(ip, settings.api_ip_whitelist)) throw new ApiError(403, `当前 IP ${ip} 不在 API 白名单内`, 'ip_forbidden');
  const expected = String(settings.api_token || '').trim();
  if (!expected) throw new ApiError(503, 'API 令牌未配置，请在后台「API 接口」中保存以生成令牌', 'token_missing');
  const given = bearerToken(request);
  if (!given || !tokenEquals(given, expected)) throw new ApiError(401, '令牌无效或缺失', 'invalid_token');
  const user = await resolveApiUser(settings.api_author_uid);
  if (!user) throw new ApiError(503, 'API 发布账号不可用，请检查后台配置', 'author_missing');
  if (user.status !== 1) throw new ApiError(403, 'API 发布账号已被禁用', 'author_disabled');
  return user;
}

/* ---------------------------------- 响应 ---------------------------------- */

export function apiMeta(request: NextRequest) {
  const baseUrl = requestOrigin(request);
  return {
    name: 'isvrcms-content-api',
    version: API_VERSION,
    skill: `${baseUrl}${API_SKILL_PATH}`,
    markdown: `${baseUrl}${API_SKILL_PATH}?format=md`,
  };
}

export function apiOk<T>(request: NextRequest, data: T, message = 'ok', status = 200) {
  return NextResponse.json({ code: 200, message, data, skill: apiMeta(request) }, { status, headers: CORS_HEADERS });
}

export function apiFail(request: NextRequest, error: unknown) {
  if (error instanceof ApiError) {
    return NextResponse.json(
      { code: error.status, message: error.message, data: null, error: error.code, skill: apiMeta(request) },
      { status: error.status, headers: CORS_HEADERS },
    );
  }
  console.error('[api] 请求处理失败');
  return NextResponse.json(
    { code: 500, message: '服务器内部错误', data: null, error: 'server_error', skill: apiMeta(request) },
    { status: 500, headers: CORS_HEADERS },
  );
}

/* ---------------------------------- Skill 文档 ---------------------------------- */

export function buildSkillDoc(baseUrl: string, maxImages = 9) {
  return {
    name: 'InkCharmSeerPro 内容开放 API',
    version: API_VERSION,
    description: '供 AI 助手或自动化脚本学习并调用：查询、发布、删除帖子 / 图文 / 文章。写操作使用 Bearer Token 鉴权，并受后台 IP 白名单限制。',
    baseUrl: `${baseUrl}/api/open/v1`,
    skillUrl: `${baseUrl}${API_SKILL_PATH}`,
    auth: {
      type: 'bearer',
      header: 'Authorization: Bearer <API_TOKEN>',
      alternativeHeader: 'X-API-Token: <API_TOKEN>',
      note: '令牌在后台「系统设置 → API 接口」中自动生成；IP 白名单同页配置，每行一个 IP 或 CIDR，留空拒绝所有写调用。',
    },
    contentTypes: [
      { type: 'post', label: '帖子', format: 'words', content: 'HTML 或纯文本' },
      { type: 'work', label: '图文', format: 'image', content: '正文说明，配图放在 images 数组', images: `最多 ${maxImages} 张` },
      { type: 'article', label: '文章', format: 'article', content: '完整 HTML 正文', slug: '自动按标题生成' },
      { type: 'video', label: '视频', format: 'video', content: '视频说明，视频地址放在 videoUrl' },
    ],
    endpoints: [
      { method: 'GET', path: '/api/open/v1/skill', auth: false, description: '获取本说明；默认 GET /api/open/v1 也会返回此说明' },
      { method: 'GET', path: '/api/open/v1/contents', auth: false, description: '分页查询已发布内容', query: { type: 'all | post | work | video | article', page: '从 1 开始', limit: '1-50，默认 12', q: '标题 / 摘要关键词' } },
      { method: 'GET', path: '/api/open/v1/contents/{id}', auth: false, description: '按数字 ID 或 slug 获取内容详情' },
      { method: 'POST', path: '/api/open/v1/contents', auth: true, description: '发布帖子 / 图文 / 文章 / 视频；命中敏感词或开启先审后发时状态为 pending' },
      { method: 'DELETE', path: '/api/open/v1/contents/{id}', auth: true, description: '删除内容（软删除，进入回收站）；仅内容作者或管理员令牌可删除' },
    ],
    publishPayload: {
      type: 'article | post | work | video，默认 post',
      title: '必填，标题',
      content: '正文，HTML 会被净化',
      summary: '可选，留空自动截取正文',
      cover: '封面图片 URL',
      images: [`图文配图 URL，最多 ${maxImages} 张`],
      videoUrl: '视频文件 URL（type=video 时使用）',
      tags: ['最多 8 个标签，不存在会自动创建'],
      categoryId: '可选，分类 ID',
      status: 'published | draft；默认 published',
      allowComment: '是否允许评论，默认 true',
      scheduledAt: '可选，定时发布时间（ISO 8601），设置后状态为 scheduled',
      seoTitle: '可选，SEO 标题',
      seoDescription: '可选，SEO 描述',
    },
    examples: {
      publishArticle: {
        method: 'POST',
        url: `${baseUrl}/api/open/v1/contents`,
        headers: { Authorization: 'Bearer <API_TOKEN>', 'Content-Type': 'application/json' },
        body: {
          type: 'article',
          title: '示例文章标题',
          content: '<p>这里是正文内容。</p>',
          summary: '文章摘要',
          cover: 'https://example.com/cover.jpg',
          tags: ['教程', '示例'],
          status: 'published',
        },
      },
      publishWork: {
        method: 'POST',
        url: `${baseUrl}/api/open/v1/contents`,
        headers: { Authorization: 'Bearer <API_TOKEN>', 'Content-Type': 'application/json' },
        body: { type: 'work', title: '示例图文', content: '图片说明', images: ['https://example.com/1.jpg', 'https://example.com/2.jpg'], tags: ['插画'] },
      },
      delete: {
        method: 'DELETE',
        url: `${baseUrl}/api/open/v1/contents/123`,
        headers: { Authorization: 'Bearer <API_TOKEN>' },
      },
      curl: `curl -X POST "${baseUrl}/api/open/v1/contents" -H "Authorization: Bearer $API_TOKEN" -H "Content-Type: application/json" -d '{"type":"article","title":"Hello","content":"<p>World</p>"}'`,
    },
    response: {
      success: { code: 200, message: '发布成功', data: '内容对象或 { id }', skill: { version: API_VERSION, skill: '说明地址' } },
      error: { code: 401, message: '令牌无效或缺失', data: null, error: 'invalid_token' },
    },
    errors: {
      401: '令牌无效或缺失',
      403: 'API 未启用 / IP 不在白名单 / 无权限删除',
      404: '内容不存在',
      400: '参数错误（如标题为空）',
      503: 'API 令牌或发布账号未配置',
    },
  };
}

export function buildSkillMarkdown(doc: ReturnType<typeof buildSkillDoc>) {
  const lines: string[] = [];
  lines.push(`# ${doc.name} v${doc.version}`, '', doc.description, '');
  lines.push('## 鉴权', '', `- 请求头：\`${doc.auth.header}\``, `- 备用请求头：\`${doc.auth.alternativeHeader}\``, `- ${doc.auth.note}`, '');
  lines.push('## 接口', '');
  for (const endpoint of doc.endpoints) lines.push(`- \`${endpoint.method} ${endpoint.path}\` ${endpoint.auth ? '（需 Token）' : '（公开）'} — ${endpoint.description}`);
  lines.push('', '## 内容类型', '');
  for (const item of doc.contentTypes) lines.push(`- \`${item.type}\` ${item.label}：${item.content}${item.images ? `，${item.images}` : ''}`);
  lines.push('', '## 发布字段', '');
  for (const [key, value] of Object.entries(doc.publishPayload)) lines.push(`- \`${key}\`：${value}`);
  lines.push('', '## 示例：发布文章', '```bash', doc.examples.curl, '```');
  lines.push('', '## 示例：删除内容', '```bash', `curl -X DELETE "${doc.examples.delete.url}" -H "Authorization: Bearer $API_TOKEN"`, '```');
  lines.push('', '## 返回格式', '```json', JSON.stringify(doc.response.success, null, 2), '```');
  lines.push('', '## 错误码', '');
  for (const [code, message] of Object.entries(doc.errors)) lines.push(`- ${code}：${message}`);
  return lines.join('\n');
}

/** 默认返回 AI skill 说明；?format=md 返回 Markdown 文本 */
export async function skillResponse(request: NextRequest) {
  const maxImages = Math.min(18, Math.max(1, numeric((await getSettings()).upload_image_max_count, 9)));
  const doc = buildSkillDoc(requestOrigin(request), maxImages);
  const format = String(new URL(request.url).searchParams.get('format') || '').toLowerCase();
  if (['md', 'markdown', 'text'].includes(format)) {
    return new NextResponse(buildSkillMarkdown(doc), {
      status: 200,
      headers: { ...CORS_HEADERS, 'Content-Type': 'text/markdown; charset=utf-8' },
    });
  }
  return NextResponse.json({ code: 200, message: 'AI Skill', data: doc }, { headers: CORS_HEADERS });
}
