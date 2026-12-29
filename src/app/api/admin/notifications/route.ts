import type { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { hasPerm, requireAdmin, ok, fail } from '@/lib/http';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const admin = await requireAdmin(request, 'notify:view');
    const rows = await query<any>(
      `SELECT n.*, u.nickname, u.username FROM notifications n LEFT JOIN users u ON u.id=n.user_id ORDER BY n.id DESC LIMIT 100`,
    );
    // 通知管理不授予稿件审核权限，不能借历史快照读取稿件或驳回原因。
    if (!await hasPerm(admin, 'content:view')) {
      for (const row of rows) if (row.target_type === 'content') {
        Object.assign(row, { title: '稿件通知', content: null, preview: null, link: null, target_id: null });
      }
    }
    return ok(rows);
  } catch (error) { return fail(error); }
}
