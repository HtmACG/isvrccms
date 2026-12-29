import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/** RFC 4648 Base32（无填充），身份验证器通用密钥编码 */
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(str: string): Buffer {
  const clean = String(str || '').toUpperCase().replace(/=+$/, '').replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = ALPHABET.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** 随机生成 160 位 TOTP 密钥（Base32） */
export function generateTotpSecret(bytes = 20): string {
  return base32Encode(randomBytes(bytes));
}

export function currentTotpStep(now = Date.now()): number {
  return Math.floor(now / 1000 / 30);
}

/** RFC 6238 TOTP：HMAC-SHA1、30 秒步长、6 位数字（与 Google Authenticator 等通用 App 兼容） */
export function totpAt(secret: string, step: number, digits = 6): string {
  const key = base32Decode(secret);
  const counter = Buffer.alloc(8);
  counter.writeUInt32BE(Math.floor(step / 4294967296) >>> 0, 0);
  counter.writeUInt32BE(step >>> 0, 4);
  const hmac = createHmac('sha1', key).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) | ((hmac[offset + 1] & 0xff) << 16) | ((hmac[offset + 2] & 0xff) << 8) | (hmac[offset + 3] & 0xff);
  return String(binary % 10 ** digits).padStart(digits, '0');
}

/** 校验 6 位动态码（允许前后 window 个步长的时钟漂移）；返回命中的步长，未命中返回 null */
export function verifyTotp(secret: string, token: string, window = 1): number | null {
  const clean = String(token || '').replace(/\s+/g, '');
  if (!secret || !/^\d{6}$/.test(clean)) return null;
  const base = currentTotpStep();
  for (let d = -window; d <= window; d++) {
    const step = base + d;
    const expected = totpAt(secret, step);
    if (expected.length === clean.length && timingSafeEqual(Buffer.from(expected), Buffer.from(clean))) return step;
  }
  return null;
}