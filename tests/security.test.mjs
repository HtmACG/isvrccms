import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { auditDetail } from '../src/lib/audit-detail.ts';
import { validCsrf } from '../src/lib/csrf.ts';
import { generateTotpSecret, currentTotpStep, totpAt, verifyTotp } from '../src/lib/totp.ts';

test('审计只接受固定字段名', () => {
  const secret = randomBytes(20).toString('hex');
  const fields = ['email', 'newPassword', secret];
  const result = auditDetail('user.update', { newPassword: secret, fields });
  assert.deepEqual(JSON.parse(result), { result: 'ok', fields: ['email', 'newPassword'] });
  for (const action of ['user.update', 'messages.read', 'settings.update', 'unknown']) {
    assert.equal(auditDetail(action, { token: secret, keys: secret, nested: { secret } }).includes(secret), false);
  }
});

test('可信来源和完整令牌缺一不可', () => {
  const site = 'https://cms.example';
  const token = randomBytes(32).toString('hex');
  assert.ok(validCsrf(site, site, token, token));
  for (const origin of [null, 'null', site + '.example', 'http://cms.example', site + ':8080']) {
    assert.equal(validCsrf(site, origin, token, token), false);
  }
  for (const header of [null, '', token.slice(1), token + '0']) {
    assert.equal(validCsrf(site, site, token, header), false);
  }
  assert.equal(validCsrf('', site, token, token), false);
});

test('动态码按时间步校验，拒绝格式错误', () => {
  const secret = generateTotpSecret();
  const step = currentTotpStep();
  assert.equal(verifyTotp(secret, totpAt(secret, step)), step);
  assert.equal(verifyTotp(secret, 'invalid'), null);
});
