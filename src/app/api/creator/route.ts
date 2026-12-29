import { noticeContent } from '@/lib/notice-content';
import type { NextRequest } from 'next/server';
import { query, one } from '@/lib/db';
import { currentUser, fail, ok, ApiError } from '@/lib/http';
import { contentFromRow, creatorCardSelect, hydrateTags } from '@/lib/content';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录', 'unauthorized');
    const params = request.nextUrl.searchParams;
    const status = params.get('status') || 'all';
    const page = Math.max(1, Math.floor(Number(params.get('page')) || 1));
    if (!['all','draft','pending','rejected','scheduled','published','offline'].includes(status)) throw new ApiError(400,'无效状态');
    const stats = await one<any>(
      `SELECT COUNT(*) total,
        COUNT(IF(status='published',1,NULL)) published,
        COUNT(IF(status='pending',1,NULL)) pending,
        COUNT(IF(status='rejected',1,NULL)) rejected,
        COUNT(IF(status='draft',1,NULL)) draft,
        COUNT(IF(status='scheduled',1,NULL)) scheduled,
        COUNT(IF(status='offline',1,NULL)) offline,
        COALESCE(SUM(view_count),0) views, COALESCE(SUM(like_count),0) likes,
        COALESCE(SUM(comment_count),0) comments,
        (SELECT COUNT(*) FROM follows WHERE target_type='user' AND target_id=?) followers
       FROM contents WHERE user_id=? AND deleted_at IS NULL`,
      [viewer.id,viewer.id],
    );
    const rows = await query<any>(`${creatorCardSelect} WHERE c.user_id=? AND c.deleted_at IS NULL AND (?='all' OR c.status=?) ORDER BY c.created_at DESC,c.id DESC LIMIT 12 OFFSET ?`, [viewer.id,status,status,(page-1)*12]);
    // 首页横幅/右栏所需的只读补充：陪伴天数、身份认证、近期评论、平台通知
    const profile = await one<any>(
      `SELECT nickname, avatar, role, created_at,
        (SELECT COUNT(*) FROM cert_applications WHERE user_id=? AND status='approved')>0 certified,
        GREATEST(1, DATEDIFF(NOW(), created_at)+1) days
       FROM users WHERE id=?`,
      [viewer.id, viewer.id],
    );
    const recentComments = await query<any>(
      `SELECT c.id, c.content, c.created_at, c.content_id, u.nickname, u.avatar, ct.title c_title, ct.type c_type, ct.slug c_slug
       FROM comments c JOIN contents ct ON ct.id=c.content_id JOIN users u ON u.id=c.user_id
       WHERE ct.user_id=? AND ct.deleted_at IS NULL AND c.status='visible'
       ORDER BY c.created_at DESC LIMIT 6`,
      [viewer.id],
    );
    const source = noticeContent(viewer.id);
    const notices = await query<any>(
      `SELECT n.id, n.category, IF(n.target_type='content' AND c.id IS NULL,'内容不可用',n.title) title, n.is_read, n.created_at
       FROM notifications n ${source.join}
       WHERE n.user_id=? AND n.category IN ('announcement','system') ORDER BY n.created_at DESC,n.id DESC LIMIT 3`,
      [...source.params,viewer.id],
    );
    const recentFans = await query<any>(
      `SELECT u.nickname, u.avatar FROM follows f JOIN users u ON u.id=f.follower_id
       WHERE f.target_type='user' AND f.target_id=? ORDER BY f.created_at DESC LIMIT 3`,
      [viewer.id],
    );
    return ok({ stats, total: stats[status === 'all' ? 'total' : status], contents: await hydrateTags(rows.map(r => ({...contentFromRow(r),review_reason:r.review_reason}))), profile, recentComments, notices, recentFans });
  } catch (error) { return fail(error); }
}