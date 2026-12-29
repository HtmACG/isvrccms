import type { NextRequest } from 'next/server';
import { one, execute } from './db';
import type { SessionUser } from './auth';
import { ApiError, clientIp, hasPerm } from './http';
import { resolveRequestLocation } from './ip-location';
import { contentFromRow, contentSelect, hydrateTags } from './content';
import { getSettings, truthy, numeric } from './settings';
import { moderate } from './sensitive';
import { rateLimit } from './rate';
import { plain, cleanHtml, safeUrl, summaryFromHtml } from './sanitize';
import { audit } from './audit';
import { getCreatorState } from './creator';
import { cacheBump } from './cache';
import { pinyin } from 'pinyin-pro';

export type PublishSource = 'web' | 'api';

function slugify(title: string, type: string) {
  const text = /[a-zA-Z0-9]/.test(title) ? title : pinyin(title, { toneType: 'none', type: 'array', nonZh: 'consecutive' }).join(' ');
  const slug = text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70) || `${type}-${Date.now().toString(36)}`;
  // 纯数字 slug 必须加前缀：详情接口用 /^\d+$/ 判断「这是 id 还是 slug」，
  // 标题里只有数字（或只有中文+数字）时 slug 会退化成 "1796286426841"，
  // 结果文章永远查不到，还会撞上同号 id 的其它内容。
  return /^\d+$/.test(slug) ? `${type}-${slug}` : slug;
}

async function uniqueSlug(type: string, base: string) {
  let slug = base; let n = 2;
  while (await one('SELECT id FROM contents WHERE type=? AND slug=? LIMIT 1', [type, slug])) slug = `${base}-${n++}`;
  return slug;
}

/** 发布帖子 / 图文 / 文章 / 视频：网页与开放 API 共用同一套校验与审核逻辑 */
export async function publishContent(request: NextRequest, viewer: SessionUser, body: any, source: PublishSource = 'web') {
  const type = ['post', 'work', 'video', 'article'].includes(body.type) ? body.type : 'post';
  const title = plain(body.title || '').slice(0, 255);
  if (!title) throw new ApiError(400, '请填写标题', 'bad_request');
  const settings = await getSettings();
  // 发布频率限制（每小时，后台「内容安全」配置）
  if (truthy(settings.rate_limit_enable, false) && !(await rateLimit(`publish:${viewer.id}`, Math.max(1, numeric(settings.rate_limit_post, 60)), 3600_000))) {
    throw new ApiError(429, '发布过于频繁，请稍后再试', 'too_many_requests');
  }
  // 强制实名：未通过实名认证的普通用户禁止发布
  const staff = source === 'web' && !viewer.adminPending && ['super', 'admin'].includes(viewer.role);
  if (truthy(settings.realname_force, false) && !staff) {
    const verified = await one("SELECT 1 FROM realname_applications WHERE user_id=? AND status='approved' LIMIT 1", [viewer.id]);
    if (!verified) throw new ApiError(403, '平台已开启强制实名，请先完成实名认证后再发布', 'realname_required');
  }
  const isCreator = staff || (await getCreatorState(viewer.id, false)).isCreator;
  // 图文 / 视频 / 文章投稿需创作者认证；论坛（post）免认证但仅纯文本（媒体门槛在下面校验）
  if (type !== 'post' && !isCreator) throw new ApiError(403, '图文 / 视频 / 文章投稿需先完成创作者认证，快去申请吧 (๑•̀ㅂ•́)و✧', 'creator_required');
  const auditKey = type === 'article' ? 'article_audit' : type === 'video' ? 'video_audit' : 'post_audit';
  // 论坛非创作者发帖强制内容审核（即使后台未开 post_audit）
  const needsAudit = (truthy(settings[auditKey], false) || (type === 'post' && !isCreator)) && !staff;
  const draft = body.status === 'draft';
  let status = draft ? 'draft' : needsAudit ? 'pending' : 'published';
  const rawContent = cleanHtml(body.content || '');
  const contentCheck = await moderate(rawContent);
  const titleCheck = await moderate(title);
  const content = contentCheck.text;
  const summary = plain(body.summary || '').slice(0, 500) || summaryFromHtml(content);
  if (contentCheck.hit || titleCheck.hit) status = 'pending';
  const scheduledAtRaw = body.scheduledAt ? new Date(body.scheduledAt) : null;
  const scheduledAt = scheduledAtRaw && !Number.isNaN(scheduledAtRaw.getTime()) ? scheduledAtRaw : null;
  const scheduled = scheduledAt && scheduledAt.getTime() > Date.now() && !draft;
  if (scheduled) status = 'scheduled';
  const images = Array.isArray(body.images) ? body.images.map(safeUrl).filter(Boolean).slice(0, Math.min(18, Math.max(1, numeric(settings.upload_image_max_count, 9)))) : [];
  // 论坛免认证但仅纯文本：非创作者带图片 / 封面 / 视频一律拦截，引导去认证
  if (type === 'post' && !isCreator && (images.length > 0 || safeUrl(body.cover) || safeUrl(body.videoUrl))) {
    throw new ApiError(403, '论坛发帖仅支持纯文本；上传图片 / 视频等媒体需先完成创作者认证哦 (｡•́︿•̀｡)', 'creator_required');
  }
  const slug = await uniqueSlug(type, slugify(title, type));
  // 分类必须真实存在且启用，非法值静默回落为未分类（不阻断发布）
  let categoryId: number | null = null;
  if (body.categoryId) {
    const cat = await one('SELECT id FROM categories WHERE id=? AND status=1 LIMIT 1', [Number(body.categoryId)]);
    if (cat) categoryId = Number(body.categoryId);
  }
  const visibility = ['public', 'followers', 'private'].includes(body.visibility) ? body.visibility : 'public';
  let boardId: number | null = null;
  if (body.boardId) {
    const board = await one<any>('SELECT id FROM forum_boards WHERE id=? AND status=1 LIMIT 1', [Number(body.boardId)]);
    if (!board) throw new ApiError(400, '所选板块不存在或已关闭', 'bad_request');
    boardId = board.id;
  }
  const extra = {
    ...(body.seoTitle ? { seo_title: plain(body.seoTitle) } : {}),
    ...(body.seoDescription ? { seo_description: plain(body.seoDescription) } : {}),
    // N-05：mentions 归一为 {id,nickname}（渲染侧本就按此结构消费）；vote 仅收普通对象，杜绝异常 JSON 落库
    ...(Array.isArray(body.mentions) ? { mentions: body.mentions.filter((m: any) => m && Number.isInteger(Number(m.id)) && typeof m.nickname === 'string').slice(0, 20).map((m: any) => ({ id: Number(m.id), nickname: m.nickname.slice(0, 50) })) } : {}),
    ...(body.vote && typeof body.vote === 'object' && !Array.isArray(body.vote) ? { vote: body.vote } : {}),
  };
  const ip = clientIp(request);
  const ipLocation = await resolveRequestLocation(request, ip);
  const result = await execute(
    `INSERT INTO contents (type,format,user_id,category_id,board_id,title,slug,summary,content,cover,images,video_url,status,allow_comment,visibility,location,declaration,declaration_note,scheduled_at,published_at,extra,created_at,updated_at,ip,ip_location)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    `,
    [
      type, body.format || (type === 'video' ? 'video' : type === 'article' ? 'article' : type === 'work' ? 'image' : 'words'), viewer.id, categoryId, boardId,
      titleCheck.text, slug, summary, content, safeUrl(body.cover), JSON.stringify(images), safeUrl(body.videoUrl), status,
      body.allowComment === false ? 0 : 1, visibility, plain(body.location || '') || null,
      plain(body.declaration || '') || null, plain(body.declarationNote || '') || null,
      scheduledAt, status === 'published' ? new Date() : null, JSON.stringify(extra), new Date(), new Date(),
      ip, ipLocation,
    ],
  );
  if (Array.isArray(body.tags)) {
    for (const name of body.tags.slice(0, 8)) {
      const clean = plain(name).slice(0, 50); if (!clean) continue;
      let tag = await one<any>('SELECT id FROM tags WHERE name=? LIMIT 1', [clean]);
      if (!tag) {
        const slugT = slugify(clean, 'tag');
        const r = await execute('INSERT INTO tags (name,slug) VALUES (?,?)', [clean, slugT]);
        tag = { id: r.insertId };
      }
      await execute('INSERT IGNORE INTO content_tags (content_id,tag_id) VALUES (?,?)', [result.insertId, tag.id]);
    }
  }
  await audit(request, viewer.id, source === 'api' ? 'api.content.create' : 'content.create', 'content', result.insertId, { type, status, source });
  const row = await one<any>(`${contentSelect} WHERE c.id=?`, [result.insertId]);
  const item = contentFromRow(row);
  await hydrateTags([item]);
  return { item, status, message: status === 'pending' ? '已提交审核' : '发布成功' };
}

/** 删除内容（软删除）：内容作者或管理员可删除；id 同时兼容 slug */
export async function deleteContent(request: NextRequest, viewer: SessionUser, idOrSlug: string, source: PublishSource = 'web') {
  const byId = /^\d+$/.test(idOrSlug);
  const row = await one<any>(`SELECT * FROM contents WHERE ${byId ? 'id=?' : 'slug=?'} LIMIT 1`, [byId ? Number(idOrSlug) : idOrSlug]);
  if (!row || row.deleted_at) throw new ApiError(404, '内容不存在或已删除', 'not_found');
  const privileged = source === 'web' && await hasPerm(viewer, 'content:delete');
  if (row.user_id !== viewer.id && !privileged) throw new ApiError(403, '没有权限删除该内容', 'forbidden');
  if (!privileged && !truthy((await getSettings()).post_delete_enable, true)) throw new ApiError(403, '平台已关闭作者自行删除内容', 'forbidden');
  await execute("UPDATE contents SET deleted_at=NOW(), status='offline' WHERE id=?", [row.id]);
  await audit(request, viewer.id, source === 'api' ? 'api.content.delete' : 'content.delete', 'content', row.id, { source, type: row.type });
  await cacheBump('content');
  return { id: row.id as number, type: row.type as string, title: row.title as string };
}
