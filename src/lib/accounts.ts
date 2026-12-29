import type { PoolConnection, ResultSetHeader } from 'mysql2/promise';
import { withTransaction } from './db';
import { ApiError } from './http';

export async function consumeCode(conn:PoolConnection, id:number) {
  const [used] = await conn.execute<ResultSetHeader>(
    'UPDATE email_codes SET used=1 WHERE id=? AND used=0 AND expires_at>NOW() AND attempts<5',[id]);
  if (!used.affectedRows) throw new ApiError(400,'验证码已使用或已过期');
}

export async function createAccount(sql:string, args:unknown[], code?:number, oauth?:[string,string]) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await withTransaction(async conn => {
        const [rows] = await conn.query<any[]>('SELECT COALESCE(MAX(fur_id),20000)+1 AS nextId FROM users');
        if (code) await consumeCode(conn,code);
        const [result] = await conn.execute<ResultSetHeader>(sql,[rows[0].nextId,...args]);
        if (oauth) await conn.execute('INSERT INTO user_oauth(user_id,provider,provider_uid) VALUES (?,?,?)',[result.insertId,...oauth]);
        return result;
      });
    } catch (e:any) {
      if (e.errno === 1213 || (e.errno === 1062 && e.sqlMessage?.includes('uk_users_fur'))) continue;
      if (e.errno === 1062) throw new ApiError(409,'登录账号或邮箱已被使用');
      throw e;
    }
  }
  throw new ApiError(409,'开户冲突，请稍后重试');
}
