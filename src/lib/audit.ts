import type { PoolConnection, ResultSetHeader } from 'mysql2/promise';
import type { NextRequest } from 'next/server';
import { execute, one } from './db';
import { auditDetail } from './audit-detail';
import { clientIp } from './http';

export async function audit(request: NextRequest, actorId: number | null, action: string, targetType?: string, targetId?: number | bigint, detail?: unknown) {
  await execute(
    'INSERT INTO audit_logs (actor_id, action, target_type, target_id, detail, ip, user_agent) VALUES (?,?,?,?,?,?,?)',
    [actorId, action, targetType || null, targetId || null, auditDetail(action, detail), clientIp(request), ''],
  );
}

export async function notify(input: {
  userId: number;
  actorId?: number | null;
  category?: string;
  title?: string;
  content?: string;
  link?: string;
  targetType?: string;
  targetId?: number;
}, conn?: PoolConnection): Promise<number> {
  if (!input.userId || input.userId === input.actorId) return 0;
  const insert = conn
    ? async (sql: string, params: any[]) => (await conn.execute<ResultSetHeader>(sql, params))[0]
    : execute;
  const result = await insert(
    'INSERT INTO notifications (user_id, actor_id, category, title, content, preview, link, target_type, target_id) VALUES (?,?,?,?,?,?,?,?,?)',
    [
      input.userId,
      input.actorId || null,
      input.category || 'system',
      input.title || null,
      input.content || null,
      input.content ? input.content.replace(/<[^>]*>/g, '').slice(0, 120) : null,
      input.link || null,
      input.targetType || null,
      input.targetId || null,
    ],
  );
  return Number(result.insertId);
}

export async function getSetting<T = unknown>(key: string, fallback: T): Promise<T> {
  const row = await one<{ svalue: string }>('SELECT svalue FROM settings WHERE skey = ?', [key]);
  if (!row) return fallback;
  try {
    return JSON.parse(row.svalue) as T;
  } catch {
    return (row.svalue as unknown as T) ?? fallback;
  }
}

export async function setSetting(key: string, value: unknown) {
  const raw = typeof value === 'string' ? value : JSON.stringify(value);
  await execute(
    'INSERT INTO settings (skey, svalue) VALUES (?,?) ON DUPLICATE KEY UPDATE svalue = VALUES(svalue)',
    [key, raw],
  );
}

/** Record successful writes without recording message text, filenames or account fields. */
export async function auditWrite(request: NextRequest, userId: number, action: string, resource: string, id: number) {
  await audit(request,userId,action,resource,id).catch(() => console.warn('[audit] 记录失败',action));
}
