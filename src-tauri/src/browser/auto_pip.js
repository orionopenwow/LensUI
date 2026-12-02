// Mini player: which video on a page goes into picture in picture.
// Pure (no DOM calls besides reading the videos it's given), so tests can feed it fakes.
// Rust puts this in front of the expression it runs in the tab (browser/auto_pip.rs).
//
// opts.manual = false (switching tabs): only a video that's really being watched: playing,
//   with a picture, not a muted loop or a silent autoplay preview, and not tiny.
// opts.manual = true (the address bar button): any video the page allows, playing ones first.
function lensPipPick(videos, opts) {
  const manual = !!(opts && opts.manual);
  let best = null;
  let bestScore = -1;
  for (const v of videos || []) {
    if (!v || v.disablePictureInPicture) continue;
    if ((v.readyState | 0) < 1) continue;
    const playing = !v.paused && !v.ended;
    let area = 0;
    try {
      const r = v.getBoundingClientRect();
      area = Math.max(0, r.width || 0) * Math.max(0, r.height || 0);
    } catch (_) {
      area = 0;
    }
    if (!manual) {
      if (!playing || (v.readyState | 0) < 2 || !(v.videoWidth > 0)) continue;
      if (v.muted && (v.loop || v.autoplay)) continue;
      if (area < 200 * 112) continue;
    }
    const score = (playing ? 1e9 : 0) + area;
    if (score > bestScore) {
      best = v;
      bestScore = score;
    }
  }
  return best;
}
