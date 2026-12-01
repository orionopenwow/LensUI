// The few live numbers in the small apps' mini demos (tools/site/lib/minidemos.mjs): a [data-seq] steps
// through its values every data-ms, a [data-clock] counts down in m:ss. They tick only while their demo
// plays (the highlighted, hovered or focused card, or the pop-out) and never with reduced motion.
import { reducedMotion } from "./site.js";

const LIVE = ":is(.mini.is-on, .mini:hover, .mini:focus-visible, .pop-pic) .md";
const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
let last = 0;
function tick(now) {
  requestAnimationFrame(tick);
  if (now - last < 100 || document.hidden || reducedMotion()) return;
  last = now;
  for (const md of document.querySelectorAll(LIVE)) {
    if (md.closest(".is-offscreen")) continue; // off screen (js/site.js): changing text there still repaints the page
    for (const el of md.querySelectorAll("[data-seq]")) {
      const ms = +el.dataset.ms || 1200;
      if (now - (el._t ?? 0) < ms) continue;
      el._t = now;
      const vals = el.dataset.seq.split("|");
      el._i = ((el._i ?? 0) + 1) % vals.length;
      el.textContent = vals[el._i];
    }
    for (const el of md.querySelectorAll("[data-clock]")) {
      if (now - (el._t ?? 0) < 1000) continue;
      el._t = now;
      const start = +el.dataset.clock;
      el._s = el._s == null || el._s <= start - 59 ? start : el._s - 1;
      el.textContent = fmt(el._s);
    }
  }
}
requestAnimationFrame(tick);
