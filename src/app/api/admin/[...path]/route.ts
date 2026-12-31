import { validateSetting } from '@/lib/setting-rules';
import { createAccount } from '@/lib/accounts';
import { moderateComment } from '@/lib/interactions';
import { deleteMedia } from '@/lib/media';
import { serveUpload } from '@/lib/serve-upload';
import { voiceCutoff, voiceTTL } from '@/lib/voice';
import type { NextRequest } from 'next/server';
import type { ResultSetHeader } from 'mysql2';
import { query, one, execute, withTransaction } from '@/lib/db';
import bcrypt from 'bcryptjs';
import { requireAdmin, requireSuper, hasPerm, menuPermissions, fail, ok, ApiError, pageParams, clientIp } from '@/lib/http';
import { contentFromRow, contentSelect, hydrateTags } from '@/lib/content';
import { deletionRevision, manageContent } from '@/lib/content-service';
import { auditDetail } from '@/lib/audit-detail';
import { audit, notify } from '@/lib/audit';
import { grantCreatorBenefits } from '@/lib/creator';
import { publicUser, mapCategory, mapTag, mapBanner } from '@/lib/serialize';
import { bannerPages, bannerLayouts, getSettings, truthy, text, maskSecrets, SECRET_SETTING_KEYS, isMaskedSecret } from '@/lib/settings';
import { assertPasswordPolicy } from '@/lib/password';
import { admin2FAProfileState, getAdmin2FARow, markAdmin2FAVerified } from '@/lib/admin-2fa';
import { generateTotpSecret, verifyTotp } from '@/lib/totp';
import type { SessionUser } from '@/lib/auth';
import QRCode from 'qrcode';
import { generateApiToken } from '@/lib/open-api';
import { cleanHtml, escapeLike } from '@/lib/sanitize';
import { cacheBump } from '@/lib/cache';
import { PAGE_META, RESERVED_PATHS, normalizePath, parsePageConfig } from '@/lib/pages';
import { sanitizeNavConfig } from '@/lib/nav-config';
import { CJK_FONTS, LATIN_FONTS, CODE_FONTS, sanitizeFontStack } from '@/lib/font';
import { assertPublicUrl } from '@/lib/safe-url';
import { isPrivateIp, normalizeIp } from '@/lib/ip-location';

export const dynamic = 'force-dynamic';

const blockedSetting = /^(feature_points|sign_|task_|promo_|coin_|makeup_|max_sign|continuous_sign|comment_reward|like_reward|post_reward|transfer_)/;

/** 资源 → 权限模块；具体动作按 GET=view / POST/PATCH=edit / DELETE=delete 映射 */
const PERM: Record<string, string> = {
  overview: 'overview', profile: 'overview',
  contents: 'content', recycle: 'content', categories: 'content', tags: 'content', banners: 'content', 'banner-layout': 'content', sensitive: 'content', boards: 'content',
  media: 'media', comments: 'comment', messages: 'message', conversations: 'message',
  reports: 'report', bottle: 'bottle', votes: 'vote', links: 'link',
  users: 'user', roles: 'role', settings: 'setting', realname: 'realname', certs: 'cert', 'cert-templates': 'cert',
  logs: 'log', announcements: 'notify', broadcast: 'notify',
};

function resourcePerm(resource: string, action: 'view' | 'edit' | 'delete') {
  const moduleName = PERM[resource] || 'overview';
  return moduleName === 'overview' ? 'overview' : `${moduleName}:${action}`;
}

/** 安全与外部连接相关设置：值发生变化时仅允许超级管理员修改 */
const SUPER_ONLY_SETTING_RE = /^(?:code_login_|upload_|creator_quota_|custom_|api_|mail_|oauth_|captcha_|imagebed_|realname_|register_|rate_limit_|password_|session_|login_|admin_2fa|security_)/;
const SUPER_ONLY_SETTING_KEYS = new Set(['site_url', 'cookie_secure', 'cookie_domain', 'trust_proxy']);
function isSuperOnlySetting(key: string) {
  return SUPER_ONLY_SETTING_RE.test(key) || SUPER_ONLY_SETTING_KEYS.has(key);
}

/** SMTP 主机保存前校验：只允许合法域名或公网 IP 字面量，禁止回环/私网/内网域名 */
function validateSmtpHost(value: unknown): string {
  const host = String(value ?? '').trim();
  if (!host) return '';
  if (host.length > 253 || /[\s/@?#]/.test(host)) throw new ApiError(400, 'SMTP 主机格式不正确', 'bad_request');
  const bare = host.replace(/^\[|\]$/g, '');
  const looksIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(bare) || bare.includes(':');
  if (looksIp && isPrivateIp(normalizeIp(bare))) throw new ApiError(400, 'SMTP 主机不能指向内网或回环地址', 'bad_request');
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(bare)) throw new ApiError(400, 'SMTP 主机不能指向本机或内网域名', 'bad_request');
  if (!looksIp && !/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(bare)) throw new ApiError(400, 'SMTP 主机格式不正确', 'bad_request');
  return host;
}

/** 管理端设置返回：非 super 直接剔除所有敏感键（不返回掩码/长度），super 返回掩码 */
function settingsForAdmin(all: Record<string, string>, isSuper: boolean) {
  // 轮播布局单独维护，普通设置表单不应把过时值带回。
  for (const page of bannerPages) delete all['banner_layout_' + page];
  if (isSuper) return maskSecrets(all);
  const out: Record<string, string> = { ...all };
  for (const key of SECRET_SETTING_KEYS) delete out[key];
  return out;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ path?: string[] }> }) {
  try {
    const path = (await params).path || [];
    let [resource, id] = path;
    const url = new URL(request.url);
    if (!resource) resource = 'overview';
    const admin = await requireAdmin(request, resourcePerm(resource, 'view'), { skip2fa: resource === '2fa' || resource === 'profile' });
    if (resource === '2fa') {
      if (id === 'status') return ok(await admin2FAProfileState(request, admin));
      throw new ApiError(404, '接口不存在', 'not_found');
    }
    // 后台审阅私信图片/语音：仅持有「私信查看」权限的管理员可读，且与前台同口径仅限 24 小时内的文件
    if (resource === 'messages' && id === 'file') {
      const name = path[2] || '';
      if (!/^[a-f0-9-]+\.[a-z0-9]+$/.test(name)) throw new ApiError(404, '文件不存在', 'not_found');
      const file = await one(`SELECT f.id FROM media_files f WHERE f.url=? AND f.storage_driver='chat'
        AND f.kind IN ('image','audio') AND f.created_at>${voiceCutoff}`, ['/api/chat/files/' + name]);
      if (!file) throw new ApiError(404, '文件不存在或已过期', 'not_found');
      const response = await serveUpload(request, [name], true);
      response.headers.set('Cache-Control', 'private, no-store');
      return response;
    }
    if (resource === 'overview') {
      const stats = await one<any>(`SELECT
        (SELECT COUNT(*) FROM users) users, (SELECT COUNT(*) FROM users WHERE status=1) active_users,
        (SELECT COUNT(*) FROM contents WHERE deleted_at IS NULL) contents,
        (SELECT COUNT(*) FROM contents WHERE status='published' AND deleted_at IS NULL) published,
        (SELECT COUNT(*) FROM contents WHERE status='pending' AND deleted_at IS NULL) pending,
        (SELECT COUNT(*) FROM comments WHERE status='visible') comments,
        (SELECT COUNT(*) FROM reports WHERE status=0) reports,
        (SELECT COUNT(*) FROM contents WHERE DATE(created_at)=CURDATE()) today_contents,
        (SELECT COUNT(*) FROM users WHERE DATE(created_at)=CURDATE()) today_users,
        (SELECT COUNT(*) FROM comments WHERE DATE(created_at)=CURDATE()) today_comments,
        (SELECT COUNT(*) FROM secret_walls WHERE status=1) walls`);
      const trend = await query<any>(`SELECT DATE(created_at) day, COUNT(*) count FROM contents WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY) AND deleted_at IS NULL GROUP BY DATE(created_at) ORDER BY day`);
      const types = await query<any>(`SELECT type, COUNT(*) count FROM contents WHERE deleted_at IS NULL GROUP BY type`);
      const recent = !(await hasPerm(admin, 'content:view')) ? [] : await hydrateTags((await query<any>(`${contentSelect} WHERE c.deleted_at IS NULL ORDER BY c.created_at DESC LIMIT 6`)).map(contentFromRow));
      const recentUsers = !(await hasPerm(admin, 'user:view')) ? [] : await query('SELECT id,username,nickname,avatar,role,status,created_at FROM users ORDER BY id DESC LIMIT 6');
      const recentReports = !(await hasPerm(admin, 'report:view')) ? [] : await query('SELECT r.*,u.nickname reporter FROM reports r JOIN users u ON u.id=r.reporter_id WHERE r.status=0 ORDER BY r.created_at DESC LIMIT 5');
      return ok({ stats, trend, types, recent, recentUsers, recentReports });
    }
    if (resource === 'contents' || resource === 'recycle') {
      const { page, limit, offset } = pageParams(url, 12);
      const status = url.searchParams.get('status') || (resource === 'recycle' ? 'deleted' : '');
      const type = url.searchParams.get('type') || '';
      const q = (url.searchParams.get('q') || '').trim();
      const where: string[] = [resource === 'recycle' ? 'c.deleted_at IS NOT NULL' : 'c.deleted_at IS NULL'];
      const args: any[] = [];
      if (status && status !== 'all' && status !== 'deleted') { where.push('c.status=?'); args.push(status); }
      if (type && type !== 'all') { where.push('c.type=?'); args.push(type); }
      if (q) { where.push('(c.title LIKE ? OR u.nickname LIKE ?)'); args.push(`%${escapeLike(q)}%`, `%${escapeLike(q)}%`); }
      const whereSql = where.join(' AND ');
      // 队列与回收站只取定位、操作和展示所需字段。内容管理仍可勾选并导出全文。
      const queue = url.searchParams.get('projection') === 'queue';
      const select = queue
        ? `SELECT c.id,c.title,c.type,c.slug,c.revision,c.status,c.scheduled_at,c.created_at,c.deleted_at,c.is_pinned,c.is_featured,
            u.nickname FROM contents c JOIN users u ON u.id=c.user_id`
        : contentSelect;
      const sort = resource === 'recycle' ? 'c.deleted_at' : 'c.created_at';
      const rows = await query<any>(`${select} WHERE ${whereSql} ORDER BY ${sort} DESC,c.id DESC LIMIT ? OFFSET ?`, [...args, limit, offset]);
      const count = await one<{ c: number }>(`SELECT COUNT(*) c FROM contents c JOIN users u ON u.id=c.user_id WHERE ${whereSql}`, args);
      const items = queue
        ? rows.map(({nickname, scheduled_at, ...row}) => ({...row, author: {nickname}, scheduled_at: scheduled_at ? new Date(scheduled_at).toISOString() : null}))
        : await hydrateTags(rows.map(contentFromRow));
      return ok({ items, pagination: { page, limit, total: count?.c || 0, totalPages: Math.max(1, Math.ceil((count?.c || 0) / limit)) } });
    }
    if (resource === 'users') {
      const { page, limit, offset } = pageParams(url, 12);
      const q = (url.searchParams.get('q') || '').trim();
      const role = url.searchParams.get('role') || '';
      const where: string[] = ['1=1']; const args: any[] = [];
      if (q) { where.push('(username LIKE ? OR nickname LIKE ? OR email LIKE ?)'); args.push(`%${escapeLike(q)}%`, `%${escapeLike(q)}%`, `%${escapeLike(q)}%`); }
      if (role) { where.push('role=?'); args.push(role); }
      const rows = await query<any>(`SELECT u.*, ar.code admin_role_code, ar.name admin_role_name,
        (SELECT COUNT(*) FROM contents WHERE user_id=u.id AND deleted_at IS NULL) content_count,
        (SELECT COUNT(*) FROM follows WHERE target_type='user' AND target_id=u.id) follower_count,
        (SELECT COUNT(*) FROM follows WHERE target_type='user' AND follower_id=u.id) following_count,
        (SELECT COUNT(*) FROM favorites WHERE user_id=u.id) favorite_count,
        (SELECT COUNT(*) FROM comments WHERE user_id=u.id) comment_count,
        (SELECT COUNT(*) FROM contents WHERE user_id=u.id AND deleted_at IS NULL AND type='post') post_count,
        (SELECT COUNT(*) FROM contents WHERE user_id=u.id AND deleted_at IS NULL AND type='work') work_count,
        (SELECT COUNT(*) FROM contents WHERE user_id=u.id AND deleted_at IS NULL AND type='video') video_count,
        (SELECT COUNT(*) FROM contents WHERE user_id=u.id AND deleted_at IS NULL AND type='article') article_count,
        (SELECT GROUP_CONCAT(provider) FROM user_oauth WHERE user_id=u.id) oauth_providers
        FROM users u LEFT JOIN admin_roles ar ON ar.id=u.admin_role_id WHERE ${where.join(' AND ')} ORDER BY u.id DESC LIMIT ? OFFSET ?`, [...args, limit, offset]);
      const count = await one<{ c: number }>(`SELECT COUNT(*) c FROM users u WHERE ${where.join(' AND ')}`, args);
      return ok({ items: rows.map((r) => ({
        ...publicUser(r, true), admin_role: r.admin_role_code ? { code: r.admin_role_code, name: r.admin_role_name } : null,
        content_count: r.content_count, follower_count: r.follower_count,
        following_count: r.following_count, favorite_count: r.favorite_count, comment_count: r.comment_count,
        post_count: r.post_count, work_count: r.work_count, video_count: r.video_count, article_count: r.article_count,
        reg_ip: r.reg_ip || null, reg_location: r.reg_location || null, reg_country: r.reg_country || null, reg_isp: r.reg_isp || null,
        reg_device: r.reg_device || null, reg_browser: r.reg_browser || null, reg_os: r.reg_os || null,
        last_login_at: r.last_login_at || null, last_login_ip: r.last_login_ip || null,
        ban_reason: r.ban_reason || null, banned_at: r.banned_at || null, ban_until: r.ban_until || null,
        bind_qq: String(r.oauth_providers || '').split(',').includes('qq'),
      })), pagination: { page, limit, total: count?.c || 0, totalPages: Math.max(1, Math.ceil((count?.c || 0) / limit)) } });
    }
    if (resource === 'comments') {
      const { page, limit, offset } = pageParams(url, 18);
      const status = url.searchParams.get('status') || '';
      const q = (url.searchParams.get('q') || '').trim();
      const where: string[] = ['1=1']; const args: any[] = [];
      if (status && status !== 'all') { where.push('c.status=?'); args.push(status); }
      if (q) { where.push('(c.content LIKE ? OR u.nickname LIKE ?)'); args.push(`%${escapeLike(q)}%`, `%${escapeLike(q)}%`); }
      const rows = await query<any>(`SELECT c.*, u.nickname, u.avatar, co.title content_title, co.type content_type FROM comments c JOIN users u ON u.id=c.user_id JOIN contents co ON co.id=c.content_id WHERE ${where.join(' AND ')} ORDER BY c.created_at DESC LIMIT ? OFFSET ?`, [...args, limit, offset]);
      const count = await one<{ c: number }>(`SELECT COUNT(*) c FROM comments c JOIN users u ON u.id=c.user_id WHERE ${where.join(' AND ')}`, args);
      return ok({ items: rows, pagination: { page, limit, total: count?.c || 0, totalPages: Math.max(1, Math.ceil((count?.c || 0) / limit)) } });
    }
    if (resource === 'reports') {
      const { page, limit, offset } = pageParams(url, 15);
      const status = url.searchParams.get('status') || '';
      const where: string[] = ['1=1']; const args: any[] = [];
      if (status && status !== 'all') { where.push('r.status=?'); args.push(status); }
      const rows = await query<any>(`SELECT r.*, u.nickname reporter, h.nickname handler, c.title content_title FROM reports r JOIN users u ON u.id=r.reporter_id LEFT JOIN users h ON h.id=r.handled_by LEFT JOIN contents c ON c.id=r.target_id WHERE ${where.join(' AND ')} ORDER BY r.created_at DESC LIMIT ? OFFSET ?`, [...args, limit, offset]);
      const count = await one<{ c: number }>(`SELECT COUNT(*) c FROM reports r WHERE ${where.join(' AND ')}`, args);
      return ok({ items: rows, pagination: { page, limit, total: count?.c || 0, totalPages: Math.max(1, Math.ceil((count?.c || 0) / limit)) } });
    }
    if (resource === 'bottle') {
      const { page, limit, offset } = pageParams(url, 15);
      const status = url.searchParams.get('status') || '';
      const where: string[] = ['1=1']; const args: any[] = [];
      if (status && status !== 'all') { where.push('b.status=?'); args.push(status); }
      const rows = await query<any>(`SELECT b.*, u.nickname author FROM secret_walls b LEFT JOIN users u ON u.id=b.user_id WHERE ${where.join(' AND ')} ORDER BY b.created_at DESC LIMIT ? OFFSET ?`, [...args, limit, offset]);
      const count = await one<{ c: number }>(`SELECT COUNT(*) c FROM secret_walls b WHERE ${where.join(' AND ')}`, args);
      return ok({ items: rows, pagination: { page, limit, total: count?.c || 0, totalPages: Math.max(1, Math.ceil((count?.c || 0) / limit)) } });
    }
    if (['messages', 'conversations', 'realname'].includes(resource)) await audit(request, admin.id, resource + '.read');
    if (resource === 'messages') {
      // 私信记录监控：仅返回最新 50 条；附带 24 小时内的媒体代理地址（管理员会话可直接预览图片/播放语音）
      const rows = await query<any>(`SELECT m.id, m.conversation_id, m.content, m.msg_type, m.status, m.media_url, m.duration, m.created_at, ${voiceTTL},
        su.id sender_id, su.nickname sender_nickname, su.avatar sender_avatar,
        ru.id receiver_id, ru.nickname receiver_nickname, ru.avatar receiver_avatar
        FROM messages m
        JOIN users su ON su.id=m.sender_id
        LEFT JOIN conversation_members cm ON cm.conversation_id=m.conversation_id AND cm.user_id<>m.sender_id
        LEFT JOIN users ru ON ru.id=cm.user_id
        ORDER BY m.id DESC LIMIT 50`);
      const timed = new Set(['image', 'voice']);
      const items = rows.map((r) => {
        const isMedia = timed.has(r.msg_type);
        const name = isMedia && r.media_url
          ? /^\/api\/chat\/files\/([a-f0-9-]+\.[a-z0-9]+)$/.exec(String(r.media_url))?.[1] : undefined;
        const mediaUrl = isMedia && Number(r.voice_ttl_ms) > 0 && name ? '/api/admin/messages/file/' + name : null;
        const mediaExpired = isMedia && r.status === 'sent' && !mediaUrl;
        delete r.voice_ttl_ms;
        return { ...r, media_url: mediaUrl, media_expired: mediaExpired };
      });
      return ok({ items });
    }
    if (resource === 'conversations') {
      const rows = await query<any>(`SELECT c.id, c.type, c.created_at, c.updated_at,
        (SELECT COUNT(*) FROM messages m WHERE m.conversation_id=c.id) message_count,
        (SELECT GROUP_CONCAT(u.nickname SEPARATOR ' ↔ ') FROM conversation_members cm JOIN users u ON u.id=cm.user_id WHERE cm.conversation_id=c.id) members,
        (SELECT m.content FROM messages m WHERE m.conversation_id=c.id ORDER BY m.id DESC LIMIT 1) last_message
        FROM conversations c ORDER BY c.updated_at DESC LIMIT 100`);
      return ok(rows);
    }
    if (resource === 'boards') {
      const rows = await query<any>('SELECT b.*, (SELECT COUNT(*) FROM contents x WHERE x.board_id=b.id AND x.deleted_at IS NULL) post_count FROM forum_boards b ORDER BY b.sort, b.id');
      return ok(rows);
    }
    if (resource === 'categories') return ok((await query('SELECT c.*, (SELECT COUNT(*) FROM contents x WHERE x.category_id=c.id AND x.deleted_at IS NULL) content_count FROM categories c ORDER BY kind,sort,id')).map(mapCategory));
    if (resource === 'tags') return ok((await query('SELECT * FROM tags ORDER BY id DESC')).map(mapTag));
    if (resource === 'banner-layout') return ok(bannerLayouts(await getSettings(true)));
    if (resource === 'banners') return ok((await query('SELECT * FROM banners ORDER BY sort,id')).map(mapBanner));
    if (resource === 'links') return ok(await query('SELECT * FROM friend_links ORDER BY sort,id'));
    if (resource === 'roles') return ok(await query('SELECT r.*, (SELECT COUNT(*) FROM users u WHERE u.admin_role_id=r.id) user_count FROM admin_roles r ORDER BY r.sort,r.id'));
    if (resource === 'logs') {
      const { page, limit, offset } = pageParams(url, 20);
      const rows = await query<any>('SELECT l.id,l.actor_id,l.action,l.target_type,l.target_id,l.ip,l.created_at,l.detail, u.nickname, u.username FROM audit_logs l LEFT JOIN users u ON u.id=l.actor_id ORDER BY l.id DESC LIMIT ? OFFSET ?', [limit, offset]);
      for (const row of rows) {
        // 对历史记录重新投影，不回传旧的请求原文。
        row.detail = row.detail?.result === 'ok' ? JSON.parse(auditDetail(row.action, row.detail)) : null;
      }
      const count = await one<{ c: number }>('SELECT COUNT(*) c FROM audit_logs');
      return ok({ items: rows, pagination: { page, limit, total: count?.c || 0, totalPages: Math.max(1, Math.ceil((count?.c || 0) / limit)) } });
    }
    if (resource === 'settings') {
      const settings = await getSettings(true);
      return ok(settingsForAdmin(settings, admin.role === 'super'));
    }
    if (resource === 'realname') return ok(await query('SELECT r.id,r.user_id,r.type,CONCAT(LEFT(r.real_name,1),\'**\') real_name,r.id_no_masked,r.status,r.reject_reason,r.created_at,r.reviewed_at,r.verified_at,u.nickname,u.username,u.avatar FROM realname_applications r JOIN users u ON u.id=r.user_id ORDER BY r.created_at DESC'));
    if (resource === 'certs') return ok(await query('SELECT c.*, u.nickname, u.username FROM cert_applications c JOIN users u ON u.id=c.user_id ORDER BY c.created_at DESC'));
    if (resource === 'cert-templates') return ok(await query('SELECT * FROM cert_templates ORDER BY sort,id'));
    if (resource === 'media') {
      const { page, limit, offset } = pageParams(url, 24);
      const kind = url.searchParams.get('kind') || '';
      const where = "WHERE storage_driver<>'chat'" + (kind ? ' AND kind=?' : ''); const args = kind ? [kind] : [];
      const rows = await query<any>(`SELECT * FROM media_files ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, [...args, limit, offset]);
      const count = await one<{ c: number }>(`SELECT COUNT(*) c FROM media_files ${where}`, args);
      return ok({ items: rows, pagination: { page, limit, total: count?.c || 0, totalPages: Math.max(1, Math.ceil((count?.c || 0) / limit)) } });
    }
    if (resource === 'sensitive') return ok(await query('SELECT * FROM sensitive_words ORDER BY id DESC'));
    if (resource === 'announcements') return ok(await query('SELECT * FROM announcements ORDER BY id DESC'));
    if (resource === 'profile') {
      const profile = publicUser(await one('SELECT * FROM users WHERE id=?', [admin.id]), true);
      return ok({ ...profile, ...await menuPermissions(admin, [...Object.values(PERM), 'cache']), twoFactor: await admin2FAProfileState(request, admin) });
    }
    throw new ApiError(404, '接口不存在', 'not_found');
  } catch (error) { return fail(error); }
}

/** 公告发布广播（旧版公告审批通过即全员通知口径）：category=announcement，消息中心「公告」分组可见；失败不影响公告保存 */
async function broadcastAnnouncement(title: string, content: string) {
  try {
    await execute(
      `INSERT INTO notifications (user_id, category, title, content, link)
       SELECT id, 'announcement', ?, ?, '/chat?tab=notification&cat=announcement' FROM users WHERE status=1`,
      [String(title || '站点公告').slice(0, 100), String(content || '').slice(0, 500)],
    );
  } catch { /* 广播失败不影响公告保存 */ }
}

async function handlePost(request: NextRequest, { params }: { params: Promise<{ path?: string[] }> }) {
  try {
    const path = (await params).path || [];
    const [resource, id] = path;
    const admin = await requireAdmin(request, resourcePerm(resource || 'overview', 'edit'), { skip2fa: resource === '2fa' });
    const body = await request.json().catch(() => ({}));
    if (resource === '2fa') return await handleTwoFactor(request, id, body, admin);
    if (resource === 'users') {
      const username = String(body.username || '').trim();
      const nickname = String(body.nickname || username).trim();
      const password = String(body.password || '');
      if (!/^[a-zA-Z0-9_]{3,24}$/.test(username)) throw new ApiError(400, '用户名需为 3-24 位字母、数字或下划线', 'bad_request');
      assertPasswordPolicy(password, await getSettings());
      if (await one('SELECT id FROM users WHERE username=? LIMIT 1', [username])) throw new ApiError(409, '用户名已存在', 'conflict');
      const email = String(body.email || '').trim().toLowerCase() || null;
      if (email && await one('SELECT id FROM users WHERE email=? LIMIT 1', [email])) throw new ApiError(409, '邮箱已被注册', 'conflict');
      const role = ['admin', 'super'].includes(body.role) ? body.role : 'user';
      if (role !== 'user') await requireSuper(request);
      const r = await createAccount('INSERT INTO users (fur_id,username,nickname,password,email,role,status,created_at) VALUES (?,?,?,?,?,?,?,NOW())', [username, nickname.slice(0, 30) || username, await bcrypt.hash(password, 10), email, role, body.status === 0 ? 0 : 1]);
      await audit(request, admin.id, 'user.create', 'user', r.insertId, { username, role });
      return ok({ id: r.insertId }, '用户已创建', 201);
    }
    if (resource === 'categories') {
      const r = await execute('INSERT INTO categories (kind,name,slug,description,icon,sort,status) VALUES (?,?,?,?,?,?,?)', [body.kind || 'post', body.name, body.slug || `cat-${Date.now()}`, body.description || null, body.icon || null, Number(body.sort || 0), body.status ? 1 : 0]);
      await audit(request, admin.id, 'category.create', 'category', r.insertId);
      return ok({ id: r.insertId }, '已创建', 201);
    }
    if (resource === 'boards') {
      const name = String(body.name || '').trim();
      if (!name) throw new ApiError(400, '请填写板块名称', 'bad_request');
      const slug = String(body.slug || '').trim() || `board-${Date.now().toString(36)}`;
      if (await one('SELECT id FROM forum_boards WHERE slug=? LIMIT 1', [slug])) throw new ApiError(409, '板块标识已存在', 'conflict');
      const r = await execute('INSERT INTO forum_boards (name,slug,icon,description,sort,status) VALUES (?,?,?,?,?,?)', [name.slice(0, 50), slug.slice(0, 60), body.icon || null, body.description || null, Number(body.sort || 0), body.status === 0 ? 0 : 1]);
      await audit(request, admin.id, 'board.create', 'board', r.insertId, { name });
      return ok({ id: r.insertId }, '板块已创建', 201);
    }
    if (resource === 'tags') {
      const r = await execute('INSERT INTO tags (name,slug,is_hot) VALUES (?,?,?)', [body.name, body.slug || `tag-${Date.now()}`, body.is_hot ? 1 : 0]);
      return ok({ id: r.insertId }, '已创建', 201);
    }
    if (resource === 'banners') {
      const r = await execute('INSERT INTO banners (title,category,author,avatar,date,image,link,position,style,sort,status,page) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', [body.title || null, body.category || null, body.author || null, body.avatar || null, body.date || null, body.image, body.link || null, body.position || 'main', body.style || 'large', Number(body.sort || 0), body.status ? 1 : 0, body.page || 'home']);
      return ok({ id: r.insertId }, '已创建', 201);
    }
    if (resource === 'links') {
      const r = await execute('INSERT INTO friend_links (name,url,logo,description,sort,status) VALUES (?,?,?,?,?,?)', [body.name, body.url, body.logo || null, body.description || null, Number(body.sort || 0), body.status || 'pending']);
      await audit(request, admin.id, 'link.create', 'friend_link', r.insertId);
      return ok({ id: r.insertId }, '已创建', 201);
    }
    if (resource === 'media' && path[1] === 'meta') {
      const items = Array.isArray(body.items) ? body.items.slice(0, 1000) : [];
      let updated = 0;
      for (const it of items) {
        const url = String(it?.url || '');
        const w = Number(it?.width) > 0 ? Math.round(Number(it.width)) : null;
        const h = Number(it?.height) > 0 ? Math.round(Number(it.height)) : null;
        const d = Number(it?.duration) > 0 ? Number(it.duration) : null;
        if (!url || (w == null && h == null && d == null)) continue;
        await execute('UPDATE media_files SET width=COALESCE(?,width), height=COALESCE(?,height), duration=COALESCE(?,duration) WHERE url=?', [w, h, d, url]);
        updated++;
      }
      return ok({ updated }, '媒体元信息已补全');
    }
    if (resource === 'roles') {
      await requireSuper(request);
      const r = await execute('INSERT INTO admin_roles (code,name,data_scope,permissions,remark,status,is_builtin,sort) VALUES (?,?,?,?,?,1,0,?)', [body.code, body.name, body.data_scope || 'self', JSON.stringify(body.permissions || []), body.remark || null, Number(body.sort || 0)]);
      return ok({ id: r.insertId }, '已创建', 201);
    }
    if (resource === 'recycle') {
      const id = Number(body.id);
      if (body.action !== 'restore' || !Number.isSafeInteger(id) || id <= 0 || (body.revision !== undefined && !Number.isSafeInteger(body.revision))) throw new ApiError(400, '回收站操作无效');
      const restored = await execute("UPDATE contents SET revision=revision+1,deleted_at=NULL,status='draft',scheduled_at=NULL,published_at=NULL,is_pinned=0,is_featured=0 WHERE id=? AND deleted_at IS NOT NULL AND revision=COALESCE(?,revision)", [id,body.revision ?? null]);
      if (!restored.affectedRows) throw new ApiError(409, '回收站记录已变化，请刷新后重试');
      await audit(request, admin.id, 'content.restore', 'content', id);
      return ok({ id }, '已恢复为草稿');
    }
    if (resource === 'sensitive') {
      const words = Array.isArray(body.words) ? body.words : String(body.words || body.word || '').split(/[,，\n]/);
      let n = 0;
      for (const word of words) if (word?.trim()) { await execute('INSERT IGNORE INTO sensitive_words (word,word_key) VALUES (?,?)', [word.trim(), word.trim().toLowerCase()]); n++; }
      return ok({ count: n }, `已添加 ${n} 个敏感词`);
    }
    if (resource === 'announcements') {
      const r = await execute('INSERT INTO announcements (title,content,audience,status,published_at,created_by) VALUES (?,?,?,?,?,?)', [body.title, body.content, body.audience || 'all', body.status ? 1 : 0, body.status ? new Date() : null, admin.id]);
      if (body.status) await broadcastAnnouncement(body.title, body.content);
      return ok({ id: r.insertId }, '已创建', 201);
    }
    if (resource === 'cert-templates') {
      const r = await execute('INSERT INTO cert_templates (name,code,category,icon,color,description,requirement,need_materials,sort,status) VALUES (?,?,?,?,?,?,?,?,?,?)', [body.name, body.code, body.category || null, body.icon || null, body.color || null, body.description || null, body.requirement || null, body.need_materials ? 1 : 0, Number(body.sort || 0), body.status ? 1 : 0]);
      return ok({ id: r.insertId }, '已创建', 201);
    }
    if (resource === 'broadcast') {
      // 接收范围：userIds 非空 = 仅所选用户；否则全站正常状态用户
      const ids = Array.isArray(body.userIds) ? [...new Set(body.userIds.map((x: unknown) => Number(x)).filter((n: number) => Number.isInteger(n) && n > 0))] : [];
      const users = ids.length
        ? await query<{ id: number }>(`SELECT id FROM users WHERE status=1 AND id IN (${ids.map(() => '?').join(',')})`, ids)
        : await query<{ id: number }>('SELECT id FROM users WHERE status=1');
      if (!users.length) throw new ApiError(400, '所选用户不存在或已停用', 'bad_request');
      for (const u of users) await notify({ userId: u.id, category: 'system', title: body.title || '系统通知', content: body.content || '', link: body.link || null });
      return ok({ count: users.length }, '通知已发送');
    }
    throw new ApiError(404, '接口不存在', 'not_found');
  } catch (error) { return fail(error); }
}

async function handlePatch(request: NextRequest, { params }: { params: Promise<{ path?: string[] }> }) {
  try {
    const path = (await params).path || [];
    const [resource, id] = path;
    const admin = await requireAdmin(request);
    const body = await request.json();
    // 细粒度动作权限：内容审核与普通编辑分开；用户封禁单独校验 user:ban
    if (resource === 'contents' && id) {
      const review = ['published', 'rejected'].includes(body.status);
      if (body.status && !review && !['offline','relist'].includes(body.status)) throw new ApiError(400,'无效操作');
      if (review && Object.keys(body).some(k => !['status','reason','revision'].includes(k))) throw new ApiError(400, '审核不可同时修改其他属性');
      if (!(await hasPerm(admin, review ? 'content:review' : 'content:edit'))) throw new ApiError(403, '当前角色无该操作权限', 'forbidden');
    } else if (resource === 'users' && id) {
      if (body.ban !== undefined && (typeof body.ban !== 'boolean' || Object.keys(body).some(k => !['ban', 'ban_reason', 'ban_until'].includes(k)))) throw new ApiError(400, '无效的封禁操作');
      const needed = body.ban !== undefined ? 'user:ban' : 'user:edit';
      if (!(await hasPerm(admin, needed))) throw new ApiError(403, '当前角色无该操作权限', 'forbidden');
    } else {
      const needed = resourcePerm(resource || 'overview', 'edit');
      if (needed !== 'overview' && !(await hasPerm(admin, needed))) throw new ApiError(403, '当前角色无该操作权限', 'forbidden');
    }
    if (resource === 'contents' && id) {
      if (!/^[1-9]\d*$/.test(id)) throw new ApiError(400, '无效编号');
      return ok(await manageContent(admin.id, Number(id), body), '已更新');
    }
    if (resource === 'users' && id) {
      const row = await one<any>('SELECT * FROM users WHERE id=?', [id]);
      if (!row) throw new ApiError(404, '用户不存在', 'not_found');
      // 提权防护：角色/管理员角色/重置密码/强制下线 仅 super；super 目标的任何写操作仅 super
      const sensitive = body.role !== undefined || body.admin_role_id !== undefined || body.newPassword !== undefined || body.forceLogout !== undefined;
      if ((['super', 'admin'].includes(row.role) || row.admin_role_id || sensitive) && admin.role !== 'super') throw new ApiError(403, '仅超级管理员可执行该操作', 'forbidden');
      if (body.status !== undefined && body.status !== row.status && !(await hasPerm(admin, 'user:ban'))) throw new ApiError(403, '无权修改账号状态');
      if (body.role !== undefined && !['super','admin','creator','user'].includes(body.role)) throw new ApiError(400, '无效角色');
      if (body.status !== undefined && ![0, 1, 2].includes(body.status)) throw new ApiError(400, '无效账号状态');
      if (body.newPassword) assertPasswordPolicy(String(body.newPassword), await getSettings(), '新密码');
      if (body.ban === true) {
        if (row.role === 'super') throw new ApiError(403, '超级管理员不可封禁', 'forbidden');
        const reason = String(body.ban_reason || '').trim().slice(0, 120) || null;
        let until: Date | null = null;
        if (body.ban_until) {
          until = new Date(body.ban_until);
          if (Number.isNaN(until.getTime()) || until.getTime() <= Date.now()) throw new ApiError(400, '解封时间必须是未来时间', 'bad_request');
        }
        await execute('UPDATE users SET status=2, ban_reason=?, banned_at=NOW(), ban_until=?, token_version=token_version+1 WHERE id=?', [reason, until, id]);
        await notify({ userId: Number(id), category: 'system', title: '账号已被封禁', content: `${reason ? `封禁原因：${reason}。` : ''}${until ? `限期封禁，将于 ${until.toLocaleString('zh-CN')} 解封` : '永久封禁'}`, link: '/blackhouse' });
        await audit(request, admin.id, 'user.ban', 'user', Number(id), { reason, ban_until: body.ban_until || null });
        return ok({ id: Number(id) }, '已封禁');
      }
      if (body.ban === false) {
        await execute('UPDATE users SET status=1, ban_reason=NULL, banned_at=NULL, ban_until=NULL WHERE id=?', [id]);
        await notify({ userId: Number(id), category: 'system', title: '账号已解封', content: '你的账号已解封，恢复正常使用', link: '/' });
        await audit(request, admin.id, 'user.unban', 'user', Number(id));
        return ok({ id: Number(id) }, '已解封');
      }
      const nickname = body.nickname !== undefined ? String(body.nickname).trim().slice(0, 30) : row.nickname;
      const email = body.email !== undefined ? (String(body.email || '').trim().toLowerCase() || null) : row.email;
      if (!nickname) throw new ApiError(400, '昵称不能为空', 'bad_request');
      if (email !== row.email && admin.role !== 'super') throw new ApiError(403, '仅超级管理员可修改登录邮箱');
      if (email && await one('SELECT id FROM users WHERE email=? AND id<>? LIMIT 1', [email, id])) throw new ApiError(409, '邮箱已被其他账号使用', 'conflict');
      const status = body.status ?? row.status;
      const role = body.role ?? row.role;
      const roleId = body.admin_role_id === undefined ? row.admin_role_id : body.admin_role_id || null;
      if (row.role === 'super' && Number(id) === admin.id && (role !== 'super' || status !== 1)) throw new ApiError(400, '不能停用当前超级管理员或移除自身权限');
      const password = body.newPassword ? await bcrypt.hash(String(body.newPassword), 10) : null;
      const invalidate = Boolean(password || body.forceLogout || email !== row.email || status !== row.status || role !== row.role || roleId !== row.admin_role_id);
      await withTransaction(async conn => {
        const [changed] = await conn.execute<ResultSetHeader>(
          `UPDATE users SET nickname=?,email=?,password=COALESCE(?,password),token_version=token_version+?,
           status=?,creator_source=IF(role<>?,IF(?='creator','manual',NULL),creator_source),role=?,admin_role_id=?,ban_reason=IF(?=2,ban_reason,NULL),
           banned_at=IF(?=2,COALESCE(banned_at,NOW()),NULL),ban_until=IF(?=2,ban_until,NULL)
           WHERE id=? AND token_version=? AND role=? AND admin_role_id<=>?`,
          [nickname,email,password,Number(invalidate),status,role,role,role,roleId,status,status,status,id,row.token_version,row.role,row.admin_role_id]);
        if (!changed.affectedRows) throw new ApiError(409, '账号已变化，请刷新后重试');
        if (invalidate) {
          await conn.execute('UPDATE password_resets SET used=1 WHERE user_id=? AND used=0', [id]);
          if (row.email) await conn.execute("UPDATE email_codes SET used=1 WHERE email=? AND used=0 AND purpose IN ('login','reset','change_password')", [row.email]);
        }
        await conn.execute('INSERT INTO audit_logs (actor_id,action,target_type,target_id,detail,ip) VALUES (?,?,?,?,?,?)',
          [admin.id, 'user.update', 'user', id, auditDetail('user.update', { fields: Object.keys(body) }), clientIp(request)]);
      });
      return ok({ id: Number(id) }, '已更新');
    }
    if (resource === 'comments' && id) {
      await moderateComment(Number(id),body.status || 'hidden');
      return ok({ id: Number(id) }, '已更新');
    }
    if (resource === 'reports' && id) {
      await execute('UPDATE reports SET status=?, handle_note=?, handled_by=?, handled_at=NOW() WHERE id=?', [body.status ?? 1, body.handle_note || null, admin.id, id]);
      return ok({ id: Number(id) }, '已处理');
    }
    if (resource === 'bottle' && id) {
      const row = await one<any>('SELECT * FROM secret_walls WHERE id=?', [id]);
      if (!row) throw new ApiError(404, '留言不存在', 'not_found');
      const status = Number(body.status);
      if (![1, 2].includes(status)) throw new ApiError(400, '无效的状态', 'bad_request');
      await execute('UPDATE secret_walls SET status=? WHERE id=?', [status, id]);
      if (row.user_id) await notify({ userId: row.user_id, category: 'system', title: status === 1 ? '匿名留言已通过审核' : '匿名留言未通过审核', content: status === 1 ? '你的留言已展示在留言墙' : '你的留言未通过审核，请遵守社区规范', link: '/bottle' });
      await audit(request, admin.id, 'bottle.review', 'secret_wall', Number(id), { status });
      return ok({ id: Number(id) }, '已处理');
    }
    if (resource === 'categories' && id) {
      await execute('UPDATE categories SET name=?, slug=?, description=?, sort=?, status=? WHERE id=?', [body.name, body.slug, body.description || null, Number(body.sort || 0), body.status ? 1 : 0, id]);
      return ok({ id: Number(id) }, '已更新');
    }
    if (resource === 'boards' && id) {
      const row = await one<any>('SELECT * FROM forum_boards WHERE id=?', [id]);
      if (!row) throw new ApiError(404, '板块不存在', 'not_found');
      const slug = body.slug !== undefined ? String(body.slug).trim() : row.slug;
      if (slug !== row.slug && await one('SELECT id FROM forum_boards WHERE slug=? AND id<>? LIMIT 1', [slug, id])) throw new ApiError(409, '板块标识已存在', 'conflict');
      await execute('UPDATE forum_boards SET name=?, slug=?, icon=?, description=?, sort=?, status=? WHERE id=?', [
        body.name !== undefined ? String(body.name).trim().slice(0, 50) || row.name : row.name,
        slug, body.icon !== undefined ? (body.icon || null) : row.icon,
        body.description !== undefined ? (body.description || null) : row.description,
        body.sort !== undefined ? Number(body.sort || 0) : row.sort,
        body.status !== undefined ? (body.status ? 1 : 0) : row.status, id,
      ]);
      await audit(request, admin.id, 'board.update', 'board', Number(id));
      return ok({ id: Number(id) }, '已更新');
    }
    if (resource === 'tags' && id) {
      await execute('UPDATE tags SET name=?, slug=?, is_hot=? WHERE id=?', [body.name, body.slug, body.is_hot ? 1 : 0, id]);
      return ok({ id: Number(id) }, '已更新');
    }
    if (resource === 'banner-layout') {
      if (!bannerPages.includes(id) || !['single','triple'].includes(body?.mode)) throw new ApiError(400,'轮播布局无效');
      await execute('INSERT INTO settings (skey,svalue) VALUES (?,?) ON DUPLICATE KEY UPDATE svalue=VALUES(svalue)',
        ['banner_layout_' + id, body.mode]);
      await audit(request, admin.id, 'banner.layout', 'banners', undefined, { page: id, mode: body.mode });
      return ok({ mode: body.mode });
    }
    if (resource === 'banners' && id) {
      await execute('UPDATE banners SET title=?, image=?, link=?, position=?, style=?, sort=?, status=?, page=? WHERE id=?', [body.title || null, body.image, body.link || null, body.position || 'main', body.style || 'large', Number(body.sort || 0), body.status ? 1 : 0, body.page || 'home', id]);
      return ok({ id: Number(id) }, '已更新');
    }
    if (resource === 'links' && id) {
      await execute('UPDATE friend_links SET name=?, url=?, logo=?, description=?, sort=?, status=? WHERE id=?', [body.name, body.url, body.logo || null, body.description || null, Number(body.sort || 0), body.status || 'pending', id]);
      await audit(request, admin.id, 'link.update', 'friend_link', Number(id), { status: body.status });
      return ok({ id: Number(id) }, '已更新');
    }
    if (resource === 'settings') {
      const current = await getSettings(true);
      const finalMap = new Map<string, unknown>();
      const changedKeys: string[] = [];
      for (const [key, rawValue] of Object.entries(body)) {
        if (blockedSetting.test(key)) throw new ApiError(400, '不支持的配置项');
        // 敏感键掩码原样回传 = 未修改，跳过，避免把掩码串写进库
        if ((SECRET_SETTING_KEYS as readonly string[]).includes(key) && isMaskedSecret(rawValue)) continue;
        let v: unknown = validateSetting(key, rawValue);
        // 协议 HTML 入库前净化（防后台存储型 XSS）；上传类型与服务端硬白名单取交集
        if (key.startsWith('agreement_') && typeof v === 'string') v = cleanHtml(v);
        if (key === 'upload_image_types' && typeof v === 'string') v = v.split(',').map((x) => x.trim().toLowerCase()).filter((x) => ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(x)).join(',');
        if (key === 'page_config') v = sanitizePageConfig(v);
        // 导航栏配置：管理员自定义文字/图标/URL 与嵌套子项，入库前按白名单与层级上限递归清洗
        if (key === 'nav_config') v = sanitizeNavConfig(v);
        // 字体：key 必须命中预设白名单，数值夹到合法区间，自定义字体栈过一遍清洗。
        // 不校验的话脏值会被拼进前台 CSS，整条 font-family 失效。
        if (FONT_KEYS.has(key)) v = sanitizeFontValue(key, v);
        if (key === 'home_page') {
          const wanted = String(v || 'home');
          if (!PAGE_META.some((m) => m.key === wanted && m.homeable)) throw new ApiError(400, '无效首页');
        }
        const strVal = typeof v === 'string' ? v : JSON.stringify(v);
        if (strVal !== String(current[key] ?? '')) changedKeys.push(key);
        finalMap.set(key, v);
      }
      // 安全 / 外部连接配置：只拦截「值真的发生变化」的键，后台表单整表提交未变化不会误伤
      const forbiddenChanges = changedKeys.filter(isSuperOnlySetting);
      if (forbiddenChanges.length && admin.role !== 'super') {
        throw new ApiError(403, `仅超级管理员可修改安全配置：${forbiddenChanges.slice(0, 3).join('、')}`, 'forbidden');
      }
      // 校验外链与 SMTP 主机（仅校验发生变化的键，避免历史配置阻塞普通保存）
      for (const key of changedKeys) {
        if (key === 'site_url') {
          const val = String(finalMap.get(key) ?? '').trim();
          if (!val) throw new ApiError(400, '站点地址不能为空', 'bad_request');
          try { await assertPublicUrl(val); } catch (e) {
            throw new ApiError(400, e instanceof Error ? `站点地址不合法：${e.message}` : '站点地址不合法', 'bad_request');
          }
        }
        if (key === 'mail_smtp_host') finalMap.set(key, validateSmtpHost(finalMap.get(key)));
      }
      // 这段代码会随 /api/common/init 每次下发，体积直接压在首屏上。
      // 64KB 足够放统计脚本 / 验证标签 / 客服挂件；再大应该用外链 <script src>。
      const CUSTOM_CODE_MAX = 64 * 1024;
      for (const k of ['custom_head_code', 'custom_footer_code'] as const) {
        const val = finalMap.get(k);
        if (typeof val !== 'string') continue;
        if (new TextEncoder().encode(val).length > CUSTOM_CODE_MAX) {
          throw new ApiError(400, `${k === 'custom_head_code' ? '页头' : '页脚'}代码超过 64KB，请改用外链 <script src>`);
        }
      }
      // 首次开启 API 且令牌为空时自动生成，避免管理员手动造令牌（仅超管可修改 API 安全配置）
      if (admin.role === 'super' && finalMap.has('api_enable') && truthy(finalMap.get('api_enable'), false)) {
        const nextToken = String(finalMap.get('api_token') ?? current.api_token ?? '').trim();
        if (!nextToken) finalMap.set('api_token', generateApiToken());
      }
      // 发布账号必须真实存在（fail-closed）：变更发布账号或开启 API 时才校验，避免无关设置被历史脏值阻塞
      const enablingApi = changedKeys.includes('api_enable') && truthy(finalMap.get('api_enable'), false);
      if (changedKeys.includes('api_author_uid') || enablingApi) {
        const uid = String(finalMap.get('api_author_uid') ?? current.api_author_uid ?? '').trim();
        if (uid || truthy(finalMap.get('api_enable') ?? current.api_enable)) {
          const author = /^[1-9][0-9]*$/.test(uid) && await one("SELECT id FROM users WHERE id=? AND status=1 AND role IN ('user','creator') AND admin_role_id IS NULL", [uid]);
          if (!author) throw new ApiError(400, '请填写有效的非管理账号内部 ID');
        }
      }
      await withTransaction(async conn => {
        const keys = [...finalMap.keys()].filter(k => changedKeys.includes(k) || k === 'api_token' && !current.api_token).sort();
        for (const key of keys) {
          const v = finalMap.get(key);
          await conn.execute('INSERT INTO settings (skey,svalue) VALUES (?,?) ON DUPLICATE KEY UPDATE svalue=VALUES(svalue)', [key, typeof v === 'string' ? v : JSON.stringify(v)]);
        }
        if (keys.length) await conn.execute('INSERT INTO audit_logs (actor_id,action,target_type,detail,ip) VALUES (?,?,?,?,?)',
          [admin.id, 'settings.update', 'settings', auditDetail('settings.update', { keys: keys.length }), clientIp(request)]);
      });
      return ok(null, '设置已保存');
    }
    if (resource === 'roles' && id) {
      await requireSuper(request);
      await execute('UPDATE admin_roles SET name=?, data_scope=?, permissions=?, remark=?, status=? WHERE id=?', [body.name, body.data_scope || 'self', JSON.stringify(body.permissions || []), body.remark || null, body.status ? 1 : 0, id]);
      return ok({ id: Number(id) }, '已更新');
    }
    if (resource === 'realname' && id) {
      const row = await one<any>('SELECT * FROM realname_applications WHERE id=?', [id]);
      if (!row) throw new ApiError(404, '申请不存在', 'not_found');
      await execute('UPDATE realname_applications SET status=?, reject_reason=?, reviewer_id=?, reviewed_at=NOW(), verified_at=? WHERE id=?', [body.status || 'approved', body.reject_reason || null, admin.id, body.status === 'approved' ? new Date() : null, id]);
      await grantCreatorBenefits(row.user_id);
      await notify({ userId: row.user_id, category: 'system', title: body.status === 'approved' ? '实名认证已通过' : '实名认证未通过', content: body.reject_reason || '你的实名认证申请已处理' });
      return ok({ id: Number(id) }, '已处理');
    }
    if (resource === 'certs' && id) {
      const row = await one<any>('SELECT * FROM cert_applications WHERE id=?', [id]);
      if (!row) throw new ApiError(404, '申请不存在', 'not_found');
      const status = body.status === 'rejected' ? 'rejected' : 'approved';
      await execute('UPDATE cert_applications SET status=?, reviewer_id=?, review_remark=?, reviewed_at=NOW() WHERE id=?', [status, admin.id, body.review_remark || null, id]);
      // 认证通过 + 实名通过 后才发放创作者权益（role/10G 云盘/专有徽标）；仅认证通过时提示还需实名
      await grantCreatorBenefits(row.user_id);
      await notify({
        userId: row.user_id,
        category: 'system',
        title: status === 'approved' ? `创作者认证已通过（${row.template_name || '创作者'}）` : '创作者认证未通过',
        content: body.review_remark || (status === 'approved' ? '恭喜，你的创作者认证已通过！完成实名认证后即解锁云盘与创作者中心 (๑•̀ㅂ•́)و✧' : '你的创作者认证申请未通过，可修改材料后重新提交'),
      });
      return ok({ id: Number(id) }, '已处理');
    }
    if (resource === 'announcements' && id) {
      const old = await one<any>('SELECT status FROM announcements WHERE id=?', [id]);
      await execute('UPDATE announcements SET title=?, content=?, status=? WHERE id=?', [body.title, body.content, body.status ? 1 : 0, id]);
      if (!old?.status && body.status) await broadcastAnnouncement(body.title, body.content);
      return ok({ id: Number(id) }, '已更新');
    }
    if (resource === 'cert-templates' && id) {
      await execute('UPDATE cert_templates SET name=?, category=?, icon=?, color=?, description=?, requirement=?, need_materials=?, sort=?, status=? WHERE id=?', [body.name, body.category || null, body.icon || null, body.color || null, body.description || null, body.requirement || null, body.need_materials ? 1 : 0, Number(body.sort || 0), body.status ? 1 : 0, id]);
      return ok({ id: Number(id) }, '已更新');
    }
    throw new ApiError(404, '接口不存在', 'not_found');
  } catch (error) { return fail(error); }
}

async function handleDelete(request: NextRequest, { params }: { params: Promise<{ path?: string[] }> }) {
  try {
    const path = (await params).path || [];
    const [resource, id] = path;
    const admin = await requireAdmin(request, resourcePerm(resource || 'overview', 'delete'));
    if (resource === 'users' && id) {
      await requireSuper(request);
      const row = await one<any>('SELECT id, role, nickname FROM users WHERE id=?', [id]);
      if (!row) throw new ApiError(404, '用户不存在', 'not_found');
      if (Number(row.id) === Number(admin.id)) throw new ApiError(400, '不能删除当前登录账号', 'bad_request');
      if (row.role === 'super') throw new ApiError(403, '不能删除超级管理员', 'forbidden');
      // 删除用户：内容移入回收站、评论隐藏、解绑第三方，再删账号
      await execute("UPDATE contents SET review_required=1,scheduled_at=NULL,revision=revision+1,deleted_at=NOW(),status='offline' WHERE user_id=? AND deleted_at IS NULL", [id]);
      for (const comment of await query<{id:number}>("SELECT id FROM comments WHERE user_id=? AND status='visible'",[id])) await moderateComment(comment.id,'hidden');
      await execute('DELETE FROM user_oauth WHERE user_id=?', [id]);
      await execute('DELETE FROM users WHERE id=?', [id]);
      await audit(request, admin.id, 'user.delete', 'user', Number(id), { nickname: row.nickname });
      return ok({ id }, '用户已删除');
    }
    if (resource === 'contents' && id) {
      if (!/^[1-9][0-9]*$/.test(id)) throw new ApiError(400, '无效编号');
      const changed = await execute("UPDATE contents SET revision=revision+1,review_required=IF(status='offline',1,review_required),scheduled_at=NULL,deleted_at=NOW(),status='offline' WHERE id=? AND deleted_at IS NULL AND revision=COALESCE(?,revision)", [id,deletionRevision(request)]);
      if (!changed.affectedRows) throw new ApiError(409, '稿件已变化，请刷新后重试');
      await audit(request, admin.id, 'content.delete', 'content', Number(id));
      return ok({ id }, '已移入回收站');
    }
    if (resource === 'comments' && id) { await moderateComment(Number(id),'hidden'); return ok({ id }, '已隐藏'); }
    if (resource === 'bottle' && id) { await execute('DELETE FROM secret_walls WHERE id=?', [id]); return ok({ id }, '已删除'); }
    if (resource === 'categories' && id) { await execute('DELETE FROM categories WHERE id=?', [id]); return ok({ id }, '已删除'); }
    if (resource === 'boards' && id) {
      await execute('UPDATE contents SET board_id=NULL WHERE board_id=?', [id]);
      await execute('DELETE FROM forum_boards WHERE id=?', [id]);
      await audit(request, admin.id, 'board.delete', 'board', Number(id));
      return ok({ id }, '板块已删除，原板块内容已归入全站');
    }
    if (resource === 'tags' && id) { await execute('DELETE FROM tags WHERE id=?', [id]); return ok({ id }, '已删除'); }
    if (resource === 'banners' && id) { await execute('DELETE FROM banners WHERE id=?', [id]); return ok({ id }, '已删除'); }
    if (resource === 'links' && id) { await execute('DELETE FROM friend_links WHERE id=?', [id]); return ok({ id }, '已删除'); }
    if (resource === 'roles' && id) { await requireSuper(request); await execute('DELETE FROM admin_roles WHERE id=? AND is_builtin=0', [id]); return ok({ id }, '已删除'); }
    if (resource === 'media' && id) return ok(await deleteMedia(Number(id)), '已删除');
    if (resource === 'sensitive' && id) { await execute('DELETE FROM sensitive_words WHERE id=?', [id]); return ok({ id }, '已删除'); }
    if (resource === 'votes' && id) { await execute('DELETE FROM vote_records WHERE vote_id=?', [id]); await execute('DELETE FROM vote_options WHERE vote_id=?', [id]); await execute('DELETE FROM votes WHERE id=?', [id]); return ok({ id }, '已删除'); }
    if (resource === 'announcements' && id) { await execute('DELETE FROM announcements WHERE id=?', [id]); return ok({ id }, '已删除'); }
    if (resource === 'cert-templates' && id) { await execute('DELETE FROM cert_templates WHERE id=?', [id]); return ok({ id }, '已删除'); }
    if (resource === 'recycle' && id) {
      if (!/^[1-9][0-9]*$/.test(id)) throw new ApiError(400, '无效编号');
      const deleted = await execute(`DELETE FROM contents WHERE id=? AND deleted_at IS NOT NULL AND revision=COALESCE(?,revision)
        AND NOT EXISTS (SELECT 1 FROM comments WHERE content_id=contents.id)
        AND NOT EXISTS (SELECT 1 FROM votes WHERE content_id=contents.id)
        AND NOT EXISTS (SELECT 1 FROM favorites WHERE content_id=contents.id)
        AND NOT EXISTS (SELECT 1 FROM content_tags WHERE content_id=contents.id)
        AND NOT EXISTS (SELECT 1 FROM view_history WHERE content_id=contents.id)
        AND NOT EXISTS (SELECT 1 FROM reports WHERE target_type='content' AND target_id=contents.id)
        AND NOT EXISTS (SELECT 1 FROM likes WHERE target_type='content' AND target_id=contents.id)`, [id,deletionRevision(request)]);
      if (!deleted.affectedRows) throw new ApiError(409, '内容不在回收站或仍有关联记录');
      await audit(request, admin.id, 'content.purge', 'content', Number(id));
      return ok({ id }, '已彻底删除');
    }
    throw new ApiError(404, '接口不存在', 'not_found');
  } catch (error) { return fail(error); }
}

/* --------------------------- 写操作后的缓存失效 --------------------------- */

/** 后台资源 → 需要失效的缓存域（未列出的资源不影响公开端缓存） */
const CACHE_TAGS_BY_RESOURCE: Record<string, string[]> = {
  contents: ['content','taxonomy','home'],
  recycle: ['content','taxonomy','home'],
  comments: ['home'],
  users: ['home','content'],
  'cert-applications': ['home'],
  media: ['content'],
  votes: ['content'],
  categories: ['taxonomy'],
  tags: ['taxonomy'],
  banners: ['taxonomy'],
  'banner-layout': ['settings'],
  boards: ['taxonomy'],
  links: ['taxonomy'],
  'cert-templates': ['taxonomy'],
  settings: ['settings'],
  announcements: ['settings'],
};

async function invalidateFor(resource: string) {
  const tags = CACHE_TAGS_BY_RESOURCE[resource];
  if (!tags?.length) return;
  try {
    await cacheBump(...tags);
  } catch {
    // 缓存失效失败不能影响后台写入结果：最坏情况等 TTL 自然过期
  }
}

async function withInvalidation(
  request: NextRequest,
  context: { params: Promise<{ path?: string[] }> },
  handler: (request: NextRequest, context: { params: Promise<{ path?: string[] }> }) => Promise<Response>,
) {
  const response = await handler(request, context);
  if (response.ok) {
    const [resource] = (await context.params).path || [];
    if (resource) await invalidateFor(resource);
  }
  return response;
}

export function POST(request: NextRequest, context: { params: Promise<{ path?: string[] }> }) {
  return withInvalidation(request, context, handlePost);
}

export function PATCH(request: NextRequest, context: { params: Promise<{ path?: string[] }> }) {
  return withInvalidation(request, context, handlePatch);
}

export function DELETE(request: NextRequest, context: { params: Promise<{ path?: string[] }> }) {
  return withInvalidation(request, context, handleDelete);
}
/**
 * 页面管理配置入库前收敛：
 * - 只保留 PAGE_META 认识的页面 key（后台改版后残留的旧 key 不会污染配置）；
 * - 可编辑路径逐个过 normalizePath，拒绝非法、保留或相互冲突的路径；
 * - 不可改路径的页面（首页 / 详情页）强行写回默认前缀，防止有人在请求里直接动手脚。
 * 唯一性交给 parsePageConfig 再兜一次，这里只管单条合法性。
 */
function sanitizePageConfig(value: unknown): string {
  let obj: any = value;
  if (typeof value === 'string') {
    try { obj = JSON.parse(value); } catch { return '{}'; }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return '{}';
  const out: Record<string, { path: string; enabled: boolean }> = {};
  for (const meta of PAGE_META) {
    const item = obj[meta.key];
    if (!item || typeof item !== 'object') continue;
    const path = meta.editable && item.path != null ? normalizePath(item.path, '') : meta.path;
    const conflict = (other: string) => other !== '/' && (path === other || path.startsWith(other + '/') || other.startsWith(path + '/'));
    if (meta.editable && (!path || path === '/' || [...RESERVED_PATHS].some(conflict)
        || PAGE_META.some(p => p.key !== meta.key && conflict(p.path)) || Object.values(out).some(p => conflict(p.path)))) {
      throw new ApiError(400, meta.label + '的路径无效或与其他页面冲突');
    }
    out[meta.key] = { path, enabled: meta.disableable ? item.enabled !== false : true };
  }
  return JSON.stringify(out);
}

/** 字体设置键：命中这些才走字体清洗，其余键保持原样 */
const FONT_KEYS = new Set([
  'font_cjk', 'font_cjk_custom', 'font_latin', 'font_code',
  'font_size', 'font_scale', 'font_line_height', 'font_heading_serif',
]);

/**
 * 字体值入库前清洗。
 *
 * 这些值最终会拼进前台 CSS 的 font-family / font-size，脏数据会让整条规则失效，
 * 所以按字段分别校验：枚举键只认白名单（不认识就存空串，读取时回落默认），
 * 数值键夹到合法区间，自定义栈过 sanitizeFontStack。
 */
function sanitizeFontValue(key: string, value: unknown): string {
  const raw = typeof value === 'string' ? value : value === null || value === undefined ? '' : String(value);
  switch (key) {
    case 'font_cjk':
      return CJK_FONTS.some((f) => f.key === raw) ? raw : '';
    case 'font_latin':
      return LATIN_FONTS.some((f) => f.key === raw) ? raw : '';
    case 'font_code':
      return CODE_FONTS.some((f) => f.key === raw) ? raw : '';
    case 'font_cjk_custom':
      return sanitizeFontStack(raw);
    case 'font_size': {
      const n = Number(raw);
      return Number.isFinite(n) && n >= 0 && n <= 22 ? String(n) : '0';
    }
    case 'font_scale': {
      const n = Number(raw);
      return Number.isFinite(n) && n >= 80 && n <= 150 ? String(n) : '100';
    }
    case 'font_line_height': {
      const n = Number(raw);
      return Number.isFinite(n) && n >= 0 && n <= 2.4 ? String(n) : '0';
    }
    case 'font_heading_serif':
      return ['0', '1'].includes(raw) ? raw : '0';
    default:
      return raw;
  }
}

/** 后台二步验证接口（POST /api/admin/2fa/{setup|activate|verify|disable}） */
async function handleTwoFactor(request: NextRequest, action: string | undefined, body: any, admin: SessionUser) {
  const code = String(body.code || '').replace(/\s+/g, '');
  if (action === 'setup') {
    const existing = await getAdmin2FARow(admin.id);
    if (existing?.enabled) throw new ApiError(400, '已绑定身份验证器，如需更换请先解绑', 'bad_request');
    const settings = await getSettings();
    const issuer = text(settings.site_name, 'IsvrcCMS').slice(0, 40) || 'IsvrcCMS';
    const account = admin.username || `uid-${admin.id}`;
    const secret = generateTotpSecret();
    await execute(
      'INSERT INTO admin_2fa (user_id, secret, enabled, last_used_step, enabled_at, created_at) VALUES (?,?,0,NULL,NULL,NOW()) ON DUPLICATE KEY UPDATE secret=IF(enabled=0,VALUES(secret),secret)',
      [admin.id, secret]
    );
    const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
    const otpauth = `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
    const qr = await QRCode.toDataURL(otpauth, { errorCorrectionLevel: 'M', margin: 1, width: 240 });
    return ok({ secret, otpauth, qr, issuer, account }, '已生成绑定二维码');
  }
  if (action === 'activate') {
    const row = await getAdmin2FARow(admin.id);
    if (!row) throw new ApiError(400, '请先获取绑定二维码', 'bad_request');
    if (row.enabled) throw new ApiError(400, '二步验证已绑定，无需重复绑定', 'bad_request');
    const step = verifyTotp(row.secret, code);
    if (step === null) throw new ApiError(400, '验证码错误，请核对身份验证器显示的 6 位动态码', 'bad_request');
    const changed = await execute('UPDATE admin_2fa SET enabled=1, enabled_at=NOW(), last_used_step=? WHERE user_id=? AND secret=? AND enabled=0', [step, admin.id, row.secret]);
    if (!changed.affectedRows) throw new ApiError(409, '动态码已使用或绑定状态已变化');
    await audit(request, admin.id, 'admin.2fa.bind', 'admin_2fa', admin.id);
    const res = ok({ bound: true }, '二步验证已开启');
    await markAdmin2FAVerified(res, admin);
    return res;
  }
  if (action === 'verify') {
    const row = await getAdmin2FARow(admin.id);
    if (!row?.enabled) throw new ApiError(400, '尚未绑定身份验证器', 'bad_request');
    const step = verifyTotp(row.secret, code);
    if (step === null) throw new ApiError(400, '验证码错误，请重新输入', 'bad_request');
    if (row.last_used_step !== null && step <= Number(row.last_used_step)) throw new ApiError(400, '该验证码已使用，请等待下一个动态码', 'bad_request');
    const changed = await execute('UPDATE admin_2fa SET last_used_step=? WHERE user_id=? AND secret=? AND enabled=1 AND (last_used_step IS NULL OR last_used_step<?)', [step, admin.id, row.secret, step]);
    if (!changed.affectedRows) throw new ApiError(409, '动态码已使用或绑定状态已变化');
    const res = ok({ verified: true }, '二步验证通过');
    await markAdmin2FAVerified(res, admin);
    return res;
  }
  if (action === 'disable') {
    const row = await getAdmin2FARow(admin.id);
    if (!row?.enabled) throw new ApiError(400, '尚未绑定身份验证器', 'bad_request');
    const step = verifyTotp(row.secret, code);
    if (step === null) throw new ApiError(400, '验证码错误，请重新输入', 'bad_request');
    // 与 verify 同口径：已用过的 TOTP（step <= last_used_step）在 30s 窗口内不得重放解绑
    if (row.last_used_step !== null && step <= Number(row.last_used_step)) throw new ApiError(400, '该验证码已使用，请等待下一个动态码', 'bad_request');
    const changed = await execute('DELETE FROM admin_2fa WHERE user_id=? AND secret=? AND enabled=1 AND (last_used_step IS NULL OR last_used_step<?)', [admin.id, row.secret, step]);
    if (!changed.affectedRows) throw new ApiError(409, '动态码已使用或绑定状态已变化');
    await audit(request, admin.id, 'admin.2fa.unbind', 'admin_2fa', admin.id);
    return ok({ bound: false }, '已解除二步验证绑定');
  }
  throw new ApiError(404, '接口不存在', 'not_found');
}