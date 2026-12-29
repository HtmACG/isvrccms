/** Show a real frame (25% into the clip) as the resting preview instead of a black fade-in frame; playback still starts at 0 unless the user seeked manually. */
export function previewFrame(e: { currentTarget: HTMLVideoElement }) {
  const v = e.currentTarget;
  if (Number.isFinite(v.duration) && v.duration > 2) {
    v.dataset.preview = '1';
    v.dataset.pending = '1';
    v.currentTime = v.duration * 0.25;
  }
}

export function trackSeek(e: { currentTarget: HTMLVideoElement }) {
  const v = e.currentTarget;
  if (v.dataset.pending === '1') delete v.dataset.pending;
  else v.dataset.user = '1';
}

export function playFromStart(e: { currentTarget: HTMLVideoElement }) {
  const v = e.currentTarget;
  if (v.dataset.preview === '1' && v.dataset.user !== '1') v.currentTime = 0;
  delete v.dataset.preview;
  delete v.dataset.pending;
}