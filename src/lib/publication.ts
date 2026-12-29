export function submissionStatus(draft: boolean, needsReview: boolean, future: boolean) {
  return draft ? 'draft' : needsReview ? 'pending' : future ? 'scheduled' : 'published';
}

export function reviewStatus(current: string, action: string, future: boolean) {
  if (current !== 'pending') return null;
  if (action === 'rejected') return 'rejected';
  return action === 'published' ? submissionStatus(false, false, future) : null;
}
