import { verifyMedia } from './media';
import { submissionStatus, reviewStatus } from './publication';
import type { PoolConnection, ResultSetHeader } from 'mysql2/promise';
import type { NextRequest } from 'next/server';
import { one, query, withTransaction } from './db';
import type { SessionUser } from './auth';
import { ApiError, clientIp, hasPerm } from './http';
import { resolveRequestLocation } from './ip-location';
import { contentFromRow, contentSelect, hydrateTags } from './content';
import { getSettings, truthy, numeric } from './settings';
import { moderate } from './sensitive';
import { rateLimit } from './rate';
import { plain, cleanHtml, safeUrl, summaryFromHtml } from './sanitize';
import { notify } from './audit';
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

const conflict = () => new ApiError(409, '稿件已变化，请刷新后重试', 'conflict');
const states = ['public', 'followers', 'private'];

async function logChange(conn: PoolConnection, actor: number | null, action: string, id: number) {
  await conn.execute("INSERT INTO audit_logs(actor_id,action,target_type,target_id) VALUES (?,?,'content',?)", [actor, action, id]);
}

async function saved(id: number) {
  await cacheBump('content', 'home', 'taxonomy');
  const row = await one<any>(contentSelect + ' WHERE c.id=?', [id]);
  if (!row) throw conflict();
  return (await hydrateTags([contentFromRow(row)]))[0];
}

export async function publishContent(request: NextRequest, viewer: SessionUser, body: any, source: PublishSource = 'web', previous?: any) {
  const type = previous?.type ?? body.type ?? 'post';
  if (!['post','article','video','work'].includes(type) || (body.type && body.type !== type)) throw new ApiError(400, '稿件类型无效');
  const draft = body.status === 'draft';
  if (body.vote) throw new ApiError(400, '暂不支持创建投票');
  if (draft && previous && !['draft','rejected'].includes(previous.status)) throw new ApiError(409, '当前稿件不能转为草稿');
  if (body.status && !['published','draft'].includes(body.status)) throw new ApiError(400, '无效投稿操作');
  const title = plain(body.title || '').trim();
  if (!draft && !title) throw new ApiError(400, '请填写标题');
  if (title.length > 255 || String(body.summary || '').length > 500 || String(body.content || '').length > 500000) throw new ApiError(400, '稿件超过长度限制');
  const settings = await getSettings();
  if (!draft && truthy(settings.rate_limit_enable, false) && !(await rateLimit('publish:' + viewer.id, Math.max(1, numeric(settings.rate_limit_post, 60)), 3600000))) throw new ApiError(429, '发布过于频繁');
  const staff = source === 'web' && !viewer.adminPending && ['super','admin'].includes(viewer.role);
  const creator = staff || (await getCreatorState(viewer.id, false)).isCreator;
  if (!draft && !staff && truthy(settings.realname_force, false) && !await one("SELECT 1 FROM realname_applications WHERE user_id=? AND status='approved'", [viewer.id])) throw new ApiError(403, '请先完成实名认证');
  if (!draft && type !== 'post' && !creator) throw new ApiError(403, '请先完成创作者认证');
  const raw = cleanHtml(body.content || '');
  const tags: string[] = [...new Set<string>((Array.isArray(body.tags) ? body.tags : []).map((t: unknown) => plain(t).trim()).filter(Boolean))];
  if (tags.length > 8 || tags.some(t => t.length > 50)) throw new ApiError(400, '标签数量或长度超限');
  const checked = await Promise.all([title, raw, plain(body.summary || ''), ...tags].map(v => draft ? { text: v, hit: false } : moderate(v)));
  const content = checked[1].text;
  const summary = checked[2].text || summaryFromHtml(content);
  const images: string[] = Array.isArray(body.images) ? body.images.map(safeUrl) : [];
  const cover = safeUrl(body.cover), video = safeUrl(body.videoUrl);
  if (images.length > Math.min(18, Math.max(1, numeric(settings.upload_image_max_count, 9))) || images.some(i => !i) || (body.cover && !cover) || (body.videoUrl && !video)) throw new ApiError(400, '媒体地址或数量无效');
  if (!creator && (images.length || cover || video || /<(?:img|video|iframe)\b/i.test(content))) throw new ApiError(403, '请先完成创作者认证');
  if (!draft && (type === 'work' ? !images.length : type === 'video' ? !video : !plain(content).trim())) throw new ApiError(400, '请补充正文或对应媒体');
  const board = body.boardId ? Number(body.boardId) : null;
  const cat = body.categoryId ? Number(body.categoryId) : null;
  if (board !== null && !await one('SELECT id FROM forum_boards WHERE id=? AND status=1', [board])) throw new ApiError(400, '板块不可用');
  if (cat !== null && !await one('SELECT id FROM categories WHERE id=? AND status=1', [cat])) throw new ApiError(400, '分类不可用');
  const visibility = body.visibility ?? 'public';
  if (!states.includes(visibility)) throw new ApiError(400, '无效可见范围');
  const when = body.scheduledAt ? new Date(body.scheduledAt) : null;
  if (when && (!Number.isFinite(when.getTime()) || !/(Z|[+-]\d\d:\d\d)$/.test(body.scheduledAt))) throw new ApiError(400, '计划时间需包含时区');
  const future = !!when && when.getTime() > Date.now();
  if (future && (process.env.CMS_PANEL !== '1' || process.env.CMS_SCHEDULER === '0')) throw new ApiError(409, '定时发布尚未启用');
  const auditKey = type === 'article' ? 'article_audit' : type === 'video' ? 'video_audit' : 'post_audit';
  const needsReview = previous?.review_required || previous?.status === 'pending' || previous?.status === 'rejected' ||
    checked.some(c => c.hit) || (!staff && (!creator || truthy(settings[auditKey], false)));
  const status = submissionStatus(draft, !!needsReview, future);
  const extra = {
    ...(previous?.extra || {}),
    ...(body.seoTitle ? { seo_title: plain(body.seoTitle) } : {}),
    ...(body.seoDescription ? { seo_description: plain(body.seoDescription) } : {}),
    ...(Array.isArray(body.mentions) ? { mentions: body.mentions.slice(0,20).filter((m:any) => Number.isInteger(m?.id)).map((m:any) => ({ id: m.id, nickname: plain(m.nickname).slice(0,50) })) } : {}),
  };
  const ip = clientIp(request);
  const ipLocation = previous ? null : await resolveRequestLocation(request, ip);
  const slug = previous?.slug ?? await uniqueSlug(type, slugify(title, type));
  const fields = {
    category_id: cat, board_id: board, title: checked[0].text, summary, content, cover, images: JSON.stringify(images),
    video_url: video, status, allow_comment: Number(body.allowComment !== false), visibility,
    location: plain(body.location || '').slice(0,50) || null, declaration: plain(body.declaration || '').slice(0,50) || null,
    declaration_note: plain(body.declarationNote || '').slice(0,200) || null, scheduled_at: future ? when : null,
    extra: JSON.stringify(extra), review_reason: null, review_required: Number(status === 'pending' || (draft && needsReview)),
    ...(status !== 'published' || visibility !== 'public' ? { is_pinned: 0, is_featured: 0 } : {}),
  };
  const id = await withTransaction(async conn => {
    const inline = Array.from(content.matchAll(/(?:src|poster)="(\/uploads\/[^"]+)"/g), m => m[1]);
    await verifyMedia(conn,viewer.id,[...images,cover || '',video || '',...inline]);
    let id: number;
    if (previous) {
      const [result] = await conn.query<ResultSetHeader>("UPDATE contents SET ?,revision=revision+1,published_at=IF(?='published',COALESCE(published_at,NOW()),published_at) WHERE id=? AND revision=? AND user_id=? AND deleted_at IS NULL", [fields,status,previous.id,previous.revision,viewer.id]);
      if (!result.affectedRows) throw conflict();
      id = previous.id;
      await conn.execute('DELETE FROM content_tags WHERE content_id=?', [id]);
    } else {
      const [result] = await conn.query<ResultSetHeader>('INSERT INTO contents SET ?', { ...fields, type, user_id: viewer.id, slug, ip, ip_location: ipLocation,
        format: type === 'post' ? 'words' : type === 'work' ? 'image' : type, published_at: status === 'published' ? new Date() : null });
      id = result.insertId;
    }
    for (const tag of checked.slice(3)) {
      const [found] = await conn.query<any[]>('SELECT id FROM tags WHERE name=? LIMIT 1', [tag.text]);
      const tagId = found[0]?.id ?? (await conn.execute<ResultSetHeader>('INSERT INTO tags(name,slug) VALUES (?,?)', [tag.text, slugify(tag.text,'tag').slice(0,28) + '-' + id + '-' + checked.indexOf(tag)]))[0].insertId;
      await conn.execute('INSERT IGNORE INTO content_tags(content_id,tag_id) VALUES (?,?)', [id,tagId]);
    }
    await logChange(conn,viewer.id,previous ? 'content.update' : source === 'api' ? 'api.content.create' : 'content.create',id);
    return id;
  });
  return { item: await saved(id), status, message: { draft: '已保存草稿', pending: '待审核', scheduled: '已定时', published: '已发布' }[status] };
}

export async function editContent(request: NextRequest, viewer: SessionUser, id: number, patch: any) {
  const row = await one<any>('SELECT * FROM contents WHERE id=? AND deleted_at IS NULL',[id]);
  if (!row) throw new ApiError(404,'稿件不存在');
  if (row.user_id !== viewer.id) throw new ApiError(403,'只能编辑本人稿件');
  if (row.revision !== patch.revision || row.status === 'offline') throw conflict();
  if (Object.keys(patch).every(k => ['visibility','revision'].includes(k)) && states.indexOf(patch.visibility) > states.indexOf(row.visibility)) {
    await withTransaction(async conn => {
      const [result] = await conn.execute<ResultSetHeader>('UPDATE contents SET visibility=?,revision=revision+1,is_pinned=0,is_featured=0 WHERE id=? AND revision=? AND deleted_at IS NULL',[patch.visibility,id,row.revision]);
      if (!result.affectedRows) throw conflict();
      await logChange(conn, viewer.id,'content.visibility',id);
    });
    return saved(id);
  }
  if (row.status === 'published' && !(await hasPerm(viewer,'content:edit'))) {
    const settings = await getSettings();
    const minutes = numeric(settings.post_edit_window,30);
    if (!truthy(settings.post_edit_enable,true) || (minutes > 0 && Date.now() - new Date(row.published_at || row.created_at).getTime() > minutes * 60000)) throw new ApiError(403,'已超过编辑时限或作者编辑已关闭');
  }
  const tags = await query<{name:string}>('SELECT name FROM tags t JOIN content_tags ct ON ct.tag_id=t.id WHERE ct.content_id=?',[id]);
  const data = { ...row, categoryId: row.category_id, boardId: row.board_id, videoUrl: row.video_url,
    scheduledAt: row.scheduled_at ? new Date(row.scheduled_at).toISOString() : null, declarationNote: row.declaration_note,
    tags: tags.map(t=>t.name), allowComment: !!row.allow_comment, status: row.status === 'draft' ? 'draft' : 'published', ...patch };
  return (await publishContent(request,viewer,data,'web',row)).item;
}

// 旧客户端不发送版本号，仍按原有规则处理。新客户端的确认只对所见版本有效。
export function deletionRevision(request: NextRequest) {
  const value = request.headers.get('x-content-revision');
  if (value === null) return null;
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) throw new ApiError(400, '无效稿件版本');
  return Number(value);
}

/** 删除内容（软删除）：内容作者或管理员可删除；id 同时兼容 slug */
export async function deleteContent(request: NextRequest, viewer: SessionUser, idOrSlug: string, source: PublishSource = 'web') {
  const byId = /^\d+$/.test(idOrSlug);
  const matches = await query<any>(`SELECT * FROM contents WHERE ${byId ? 'id=?' : 'slug=?'} AND deleted_at IS NULL LIMIT 2`, [byId ? Number(idOrSlug) : idOrSlug]);
  if (matches.length > 1) throw conflict();
  const row = matches[0];
  if (!row || row.deleted_at) throw new ApiError(404, '内容不存在或已删除', 'not_found');
  const privileged = source === 'web' && await hasPerm(viewer, 'content:delete');
  if (row.user_id !== viewer.id && !privileged) throw new ApiError(403, '没有权限删除该内容', 'forbidden');
  const expected = deletionRevision(request);
  if (expected !== null && expected !== row.revision) throw conflict();
  if (!privileged && !truthy((await getSettings()).post_delete_enable, true)) throw new ApiError(403, '平台已关闭作者自行删除内容', 'forbidden');
  await withTransaction(async conn => {
    const [changed] = await conn.execute<ResultSetHeader>("UPDATE contents SET review_required=IF(status='offline',1,review_required),deleted_at=NOW(), scheduled_at=NULL,revision=revision+1,status='offline' WHERE id=? AND revision=? AND deleted_at IS NULL", [row.id,row.revision]);
    if (!changed.affectedRows) throw conflict();
    await logChange(conn,viewer.id,source === 'api' ? 'api.content.delete' : 'content.delete',row.id);
  });
  await cacheBump('content','home','taxonomy');
  return { id: row.id as number, type: row.type as string, title: row.title as string };
}

async function eligible(row: any) {
  const user = await one<any>('SELECT role,status FROM users WHERE id=?', [row.user_id]);
  if (user?.status !== 1) return false;
  if (row.board_id && !await one('SELECT id FROM forum_boards WHERE id=? AND status=1',[row.board_id])) return false;
  if (row.category_id && !await one('SELECT id FROM categories WHERE id=? AND status=1',[row.category_id])) return false;
  if (['super','admin'].includes(user.role)) return true;
  const creator = await getCreatorState(row.user_id);
  if (truthy((await getSettings()).realname_force,false) && !creator.realnameApproved) return false;
  return creator.isCreator || (row.type === 'post' && !row.cover && !row.video_url && !row.images?.length && !/<(img|video|iframe)\b/i.test(row.content));
}

export async function manageContent(actor: number, id: number, body: any) {
  const row = await one<any>('SELECT *,scheduled_at>NOW() future FROM contents WHERE id=? AND deleted_at IS NULL',[id]);
  if (!row || row.revision !== body.revision) throw conflict();
  let status = row.status;
  const flags = body.is_pinned !== undefined || body.is_featured !== undefined;
  if (flags) {
    if (body.status || row.status !== 'published' || row.visibility !== 'public') throw conflict();
    if ([body.is_pinned,body.is_featured].some(v => v !== undefined && ![0,1].includes(v))) throw new ApiError(400,'无效标记');
  } else if (row.status === 'published' && body.status === 'offline') status = 'offline';
  else if (row.status === 'offline' && body.status === 'relist') status = 'published';
  else status = reviewStatus(row.status,body.status,!!row.future);
  if (!status) throw conflict();
  if (['published','scheduled'].includes(status) && !flags && !await eligible(row)) throw new ApiError(409,'发布资格已变化');
  const reason = status === 'rejected' ? plain(body.reason || '').trim() : null;
  if (reason && reason.length > 200) throw new ApiError(400, '驳回原因不能超过 200 字');
  await withTransaction(async conn => {
    const [r] = await conn.execute<ResultSetHeader>(
      "UPDATE contents SET status=?,revision=revision+1,review_reason=?,review_required=?,is_pinned=?,is_featured=?,scheduled_at=IF(?='scheduled',scheduled_at,NULL),published_at=IF(?='published',COALESCE(published_at,NOW()),published_at) WHERE id=? AND revision=? AND status=? AND deleted_at IS NULL",
      [status,reason,Number(['offline','rejected'].includes(status)),flags ? body.is_pinned ?? row.is_pinned : 0,flags ? body.is_featured ?? row.is_featured : 0,status,status,id,row.revision,row.status]);
    if (!r.affectedRows) throw conflict();
    await logChange(conn,actor, flags ? 'content.flags' : 'content.' + status,id);
    if (row.status === 'pending') {
      const title = status === 'rejected' ? '内容未通过审核' : status === 'scheduled' ? '审核通过，已定时' : '审核通过，已发布';
      await notify({ userId: row.user_id, category: 'system', title,
        content: '《' + row.title + '》' + (reason ? ' · ' + reason : ''), targetType: 'content', targetId: id, link: '/content' }, conn);
    }
  });
  return saved(id);
}

// Each approved revision can be claimed once, even when two scans overlap.
export async function publishDue() {
  const due = await query<any>("SELECT * FROM contents WHERE status='scheduled' AND review_required=0 AND deleted_at IS NULL AND scheduled_at<=NOW() ORDER BY scheduled_at,id LIMIT 25");
  for (const row of due) {
    const allowed = await eligible(row);
    const changed = await withTransaction(async conn => {
      const [r] = await conn.execute<ResultSetHeader>(
        "UPDATE contents SET status=?,review_required=?,revision=revision+1,published_at=IF(?=1,COALESCE(published_at,NOW()),published_at),scheduled_at=NULL WHERE id=? AND revision=? AND status='scheduled' AND review_required=0 AND deleted_at IS NULL AND scheduled_at<=NOW()",
        [allowed ? 'published' : 'pending',Number(!allowed),Number(allowed),row.id,row.revision]);
      if (r.affectedRows) await logChange(conn,null,allowed ? 'content.scheduled_publish' : 'content.recheck',row.id);
      return r.affectedRows;
    });
    if (changed) await cacheBump('content','home','taxonomy');
  }
}
