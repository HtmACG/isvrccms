import type { NextRequest } from 'next/server';
import { execute } from '@/lib/db';
import { ok, fail, clientIp, ApiError } from '@/lib/http';
import svgCaptcha from 'svg-captcha';
import { createHash, randomUUID } from 'node:crypto';
import { purgeExpiredAuthRows } from '@/lib/purge';
import { rateLimit } from '@/lib/rate';

export async function GET(request: NextRequest) {
  try {
    // 频控：防批量拉取验证码囤积 / 撞库辅助（每 IP 每分钟 20 次）
    if (!(await rateLimit(`captcha:${clientIp(request)}`, 20, 60_000))) {
      throw new ApiError(429, '请求过于频繁，请稍后再试', 'too_many_requests');
    }
    const captcha = svgCaptcha.create({ size: 4, noise: 2, color: true, background: '#f5f6f8' });
    const id = randomUUID();
    // 哈希入库：拖库 / 注入也拿不到验证码明文（比对端同样取 sha256）
    const codeHash = createHash('sha256').update(captcha.text.toLowerCase()).digest('hex');
    await execute('INSERT INTO captchas (id,code,expires_at) VALUES (?,?,DATE_ADD(NOW(), INTERVAL 5 MINUTE))', [id, codeHash]);
    purgeExpiredAuthRows();
    return ok({ id, image: `data:image/svg+xml;base64,${Buffer.from(captcha.data).toString('base64')}` });
  } catch (error) { return fail(error); }
}