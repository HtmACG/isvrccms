import type { NextRequest } from 'next/server';
import { query } from '@/lib/db';
import { requireAdmin, ok, fail } from '@/lib/http';
import { publicUser } from '@/lib/serialize';

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request, 'role:view');
    const rows = await query<any>(
      `SELECT u.*, r.code admin_role_code, r.name admin_role_name,
        (SELECT COUNT(*) FROM audit_logs l WHERE l.actor_id=u.id) action_count
       FROM users u JOIN admin_roles r ON r.id=u.admin_role_id ORDER BY u.id`,
    );
    return ok(rows.map((r) => ({ ...publicUser(r, true), admin_role: { code: r.admin_role_code, name: r.admin_role_name }, action_count: r.action_count })));
  } catch (error) { return fail(error); }
}
