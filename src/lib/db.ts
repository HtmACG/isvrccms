import mysql from 'mysql2/promise';

let pool: mysql.Pool | null = null;

export function db() {
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.DB_HOST || '127.0.0.1',
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'isvrcms',
      waitForConnections: true,
      connectionLimit: 10,
      charset: 'utf8mb4',
      dateStrings: true,
    });
  }
  return pool;
}

// Never print SQL, arguments, credentials or content in performance logs.
function slow(operation: string, start: number) {
  const ms = Date.now() - start;
  if (ms >= 300) console.warn('[db] slow', { operation, ms });
}

export async function query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const start = Date.now();
  const [rows] = await db().query(sql, params).finally(() => slow('query', start));
  return rows as T[];
}

export async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(sql, params);
  return rows[0] ?? null;
}

export async function execute(sql: string, params: any[] = []) {
  const start = Date.now();
  const [result] = await db().execute(sql, params).finally(() => slow('execute', start));
  return result as mysql.ResultSetHeader;
}

/** 事务包装：独立连接 + 自动提交/回滚。用于「先查后写」必须原子的场景（如投票防并发重复） */
export async function withTransaction<T>(fn: (conn: mysql.PoolConnection) => Promise<T>): Promise<T> {
  const conn = await db().getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback().catch(() => undefined);
    throw error;
  } finally {
    conn.release();
  }
}
