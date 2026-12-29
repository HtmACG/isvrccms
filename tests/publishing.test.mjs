import test from 'node:test';
import assert from 'node:assert/strict';
import { submissionStatus, reviewStatus, manuscriptTags } from '../src/lib/publication.ts';

test('草稿和审核优先于计划时间', () => {
  assert.equal(submissionStatus(true, true, true), 'draft');
  assert.equal(submissionStatus(false, true, true), 'pending');
  assert.equal(submissionStatus(false, false, true), 'scheduled');
  assert.equal(submissionStatus(false, false, false), 'published');
});
test('只审核待审版本，逾期通过即发布', () => {
  assert.equal(reviewStatus('pending','published',true),'scheduled');
  assert.equal(reviewStatus('pending','published',false),'published');
  assert.equal(reviewStatus('pending','rejected',true),'rejected');
  assert.equal(reviewStatus('draft','published',false),null);
  assert.equal(reviewStatus('published','rejected',false),null);
});

test('稿件标签去空、去重后校验数量，超限时保留全部标签', () => {
  const eight = Array.from({length: 8}, (_, i) => '写生' + i);
  assert.deepEqual(manuscriptTags(['', ' 写生0 ', ...eight]), { tags: eight, error: '' });
  const extra = manuscriptTags([...eight, '日落']);
  assert.ok(extra.error);
  assert.equal(extra.tags[8], '日落');
  assert.equal(manuscriptTags(['画'.repeat(50)]).error, '');
  assert.ok(manuscriptTags(['画'.repeat(51)]).error);
});
