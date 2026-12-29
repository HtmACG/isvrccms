import type { ResultSetHeader } from 'mysql2';
import { withTransaction } from './db';
import { bad } from './http';

// 统一先锁账号，再消费凭证。条件不满足时连同密码及会话版本一起回滚。
export async function resetPassword(id: number, email: string, hash: string, proof: { token: string } | { codeId: number }) {
  await withTransaction(async conn => {
    const [user] = await conn.execute<ResultSetHeader>(
      'UPDATE users SET password=?,token_version=token_version+1 WHERE id=? AND email=?', [hash, id, email]);
    if (user.affectedRows !== 1) throw bad('账号信息已变化，请重新申请');
    const [claimed] = 'token' in proof
      ? await conn.execute<ResultSetHeader>(
        'UPDATE password_resets SET used=1 WHERE token=? AND user_id=? AND email=? AND used=0 AND expires_at>NOW()', [proof.token, id, email])
      : await conn.execute<ResultSetHeader>(
        'UPDATE email_codes SET used=1 WHERE id=? AND email=? AND attempts<5 AND used=0 AND expires_at>NOW()', [proof.codeId, email]);
    if (claimed.affectedRows !== 1) throw bad('凭证无效或已过期，请重新申请');
    await conn.execute('UPDATE password_resets SET used=1 WHERE user_id=? AND used=0', [id]);
    await conn.execute("UPDATE email_codes SET used=1 WHERE email=? AND purpose IN ('reset','change_password') AND used=0", [email]);
  });
}
