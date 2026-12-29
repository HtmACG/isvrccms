export function submissionStatus(draft: boolean, needsReview: boolean, future: boolean) {
  return draft ? 'draft' : needsReview ? 'pending' : future ? 'scheduled' : 'published';
}

export function reviewStatus(current: string, action: string, future: boolean) {
  if (current !== 'pending') return null;
  if (action === 'rejected') return 'rejected';
  return action === 'published' ? submissionStatus(false, false, future) : null;
}

// 与投稿服务保持一致，按去重后的标签校验，不截断输入。
export function manuscriptTags(values: string[]) {
  const tags = [...new Set(values.map(value => value.trim()).filter(Boolean))];
  const error = tags.length > 8 ? '最多填写 8 个不同标签'
    : tags.some(tag => tag.length > 50) ? '每个标签最多 50 个字符' : '';
  return { tags, error };
}
