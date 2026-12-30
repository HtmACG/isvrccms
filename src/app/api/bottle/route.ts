import type { NextRequest } from 'next/server';
import { query, one, execute } from '@/lib/db';
import { limitWrites, currentUser, fail, ok, ApiError } from '@/lib/http';
import { moderate } from '@/lib/sensitive';
import { plain } from '@/lib/sanitize';
import { getSettings, truthy } from '@/lib/settings';
import { parsePageConfig } from '@/lib/pages';

export const dynamic = 'force-dynamic';

/** 匿名留言墙（漂流瓶）：公开只返回已过审留言，且不携带任何作者信息 */
export async function GET() {
  try {
    // 双重开关：后台「页面设置 → 匿名墙」与「页面管理 → 留言墙页面」任一关闭都不再吐内容，
    // 否则前端提示页把页面盖住了、接口却还在返回数据，等于白关。
    const settings = await getSettings();
    if (!truthy(settings.secret_wall_enable, true)) return ok({ items: [], total: 0, closed: true });
    const pages = parsePageConfig(settings.page_config, settings.home_page);
    if (pages.bottle?.enabled === false) return ok({ items: [], total: 0, closed: true });
    const rows = await query<any>("SELECT id, content, created_at FROM secret_walls WHERE status=1 ORDER BY created_at DESC LIMIT 60");
    const count = await one<{ c: number }>('SELECT COUNT(*) c FROM secret_walls WHERE status=1');
    return ok({ items: rows, total: count?.c || 0 });
  } catch (error) { return fail(error); }
}

/** 发表留言：必须登录；内容进审核队列（status=0），过审后才公开展示 */
export async function POST(request: NextRequest) {
  try {
    const viewer = await currentUser(request);
    if (!viewer) throw new ApiError(401, '请先登录后再留言', 'unauthorized');
    await limitWrites('bottle',viewer.id,20);
    const settings = await getSettings();
    if (!truthy(settings.secret_wall_enable, true)) throw new ApiError(403, '匿名留言墙暂未开放', 'forbidden');
    if (parsePageConfig(settings.page_config, settings.home_page).bottle?.enabled === false) throw new ApiError(403, '匿名留言墙暂未开放', 'forbidden');
    const body = await request.json().catch(() => ({}));
    const content = plain(String(body.content || '')).trim();
    if (!content) throw new ApiError(400, '留言内容不能为空', 'bad_request');
    if (content.length > 300) throw new ApiError(400, '留言最多 300 字', 'bad_request');
    const check = await moderate(content);
    if (check.hit) throw new ApiError(400, '内容包含敏感词，请修改后再试', 'bad_request');
    const today = await one<{ c: number }>('SELECT COUNT(*) c FROM secret_walls WHERE user_id=? AND created_at >= CURDATE()', [viewer.id]);
    if ((today?.c || 0) >= 5) throw new ApiError(429, '今日留言次数已达上限，明天再来吧', 'too_many_requests');
    const r = await execute('INSERT INTO secret_walls (user_id, content, is_anonymous, status) VALUES (?,?,1,0)', [viewer.id, content]);
    return ok({ id: r.insertId }, '已提交，审核通过后将匿名展示', 201);
  } catch (error) { return fail(error); }
}