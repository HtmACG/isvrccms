import { createHash } from 'node:crypto';
import { execute, one } from '@/lib/db';
import { ApiError } from '@/lib/http';

/** 校验并一次性消费图形验证码（发送邮箱验证码前置门槛）；验证码哈希入库，比对同样取哈希 */
export async function consumeImageCaptcha(id: unknown, code: unknown) {
  const cid = String(id || '');
  const ccode = String(code || '').trim();
  if (!cid || !ccode) throw new ApiError(400, '请输入图形验证码', 'bad_request');
  const row = await one<{ code: string }>('SELECT code FROM captchas WHERE id = ? AND expires_at > NOW()', [cid]);
  // 填了但不对（含过期）：明确告知验证码错误，而不是笼统的"请输入"
  const givenHash = createHash('sha256').update(ccode.toLowerCase()).digest('hex');
  if (!row || row.code !== givenHash) throw new ApiError(400, '验证码错误', 'bad_request');
  await execute('DELETE FROM captchas WHERE id = ?', [cid]);
}