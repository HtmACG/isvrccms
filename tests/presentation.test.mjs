import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDate, formatDateTime, timeAgo } from '../src/lib/utils.ts';

test('纯日期不做时区转换，日期时间用本地 24 小时制', () => {
  assert.equal(formatDate('2024-02-29'), '2024-02-29');
  assert.equal(formatDateTime('2024-02-29'), '2024-02-29');
  assert.equal(formatDateTime(new Date(2026, 2, 4, 7, 6)), '2026-03-04 07:06');
  assert.equal(formatDateTime(new Date(2026, 2, 4, 20, 15)), '2026-03-04 20:15');
});

test('不显示无效日期或未来时间的虚假相对状态', () => {
  assert.equal(formatDate('2025-02-29'), '');
  assert.equal(formatDateTime(null), '');
  assert.equal(timeAgo('invalid'), '');
  assert.equal(timeAgo('2999-04-06'), '2999-04-06');
});
