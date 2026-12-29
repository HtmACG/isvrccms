import test from 'node:test';
import assert from 'node:assert/strict';
import { submissionStatus, reviewStatus } from '../src/lib/publication.ts';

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
