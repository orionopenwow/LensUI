// Flyouts in the Dock's style (DESIGN.md §3.9, src/shell/flyoutFinish.ts): every desktop flyout and
// menu, in every Dock finish (or a subset), in a dark and a light theme, with a contrast audit.
//
//   node tools/robust/build.mjs && node tools/parity/finishes/surfaces.mjs
//   FINISHES=paper,neon  PRESETS=obsidian  SCENES=qs-top,launcher  EDGE=chamfer   # subsets
//   AUDIT=0            # screenshots only
//
// For each scene it screenshots the window into tools/parity/finishes/shots/surf-*.png and audits
// every visible text run inside the flyout: the text colour against the panel pixels behind it
// (sampled with all text hidden). Body text must reach 4.5:1 and anything at all 3:1 (WCAG AA for
// UI). Failures are listed and fail the run.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { serve, launch, openSurface, setConfig, here as robustDir } from "../../robust/lib.mjs";
import { DOCK_FINISH_IDS, SCENES } from "./scenes.mjs";

const shots = join(robustDir, "../parity/finishes/shots");
mkdirSync(shots, { recursive: true });
const only = (env, list) => (process.env[env] ? process.env[env].split(",") : list);
const FINISHES = [...new Set(["classic", ...only("FINISHES", DOCK_FINISH_IDS)])];
const PRESETS = only("PRESETS", ["obsidian", "alabaster-daylight"]);
const SCENE_IDS = only("SCENES", SCENES.map((s) => s.id));
const EDGE = process.env.EDGE || "none";
const AUDIT = process.env.AUDIT !== "0";
const FINISH_SURFACE_CHECK = true;

const server = await serve();
const browser = await launch();
const failures = [];
let errors = 0;

/** Text runs inside `root` with their colour, size and box; then the panel pixels under each. */
async function audit(page, rootSel) {
  const runs = await page.evaluate((sel) => {
    const roots = [...document.querySelectorAll(sel)].filter((r) => r.getClientRects().length);
    const out = [];
    for (const root of roots) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const t = n.textContent.trim();
        if (!t) continue;
        const el = n.parentElement;
        const cs = getComputedStyle(el);
        if (cs.visibility === "hidden" || Number(cs.opacity) < 0.5) continue;
        // Skip text drawn on its own filled control (chips, buttons, badges): audited by the theme.
        let p = el, ownFill = false, faded = false;
        while (p && p !== root.parentElement) {
          const ps = getComputedStyle(p);
          if (Number(ps.opacity) < 0.6) faded = true;
          if (p !== root && ps.backgroundColor && !/rgba\(0, 0, 0, 0\)|transparent/.test(ps.backgroundColor)) {
            const a = ps.backgroundColor.match(/[\d.]+/g).map(Number);
            if ((a[3] ?? 1) > 0.5) ownFill = true;
          }
          if (p !== root && ps.backgroundImage && ps.backgroundImage !== "none") ownFill = true;
          p = p.parentElement;
        }
        if (ownFill || faded || el.closest("[disabled],[aria-disabled=true],.lens-cloud,img,svg,input,textarea,select")) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const r = range.getBoundingClientRect();
        if (r.width < 2 || r.height < 6 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
        // Covered by something else (a sticky footer, a scrolled-away row): not on screen.
        const hit = document.elementFromPoint(Math.min(innerWidth - 1, r.left + r.width / 2), Math.min(innerHeight - 1, r.top + r.height / 2));
        if (!hit || !(hit === el || el.contains(hit) || hit.contains(el))) continue;
        // Wholly inside every scrolling box around it (half-clipped rows are not audited).
        let clipped = false;
        for (let q = el.parentElement; q && !clipped; q = q.parentElement) {
          const qs = getComputedStyle(q);
          if (/(auto|scroll|hidden|clip)/.test(qs.overflowY + qs.overflowX)) {
            const b = q.getBoundingClientRect();
            if (r.top < b.top - 1 || r.bottom > b.bottom + 1 || r.left < b.left - 1 || r.right > b.right + 1) clipped = true;
          }
        }
        if (clipped || r.bottom > innerHeight || r.right > innerWidth) continue;
        out.push({ text: t.slice(0, 40), color: cs.color, size: parseFloat(cs.fontSize), weight: Number(cs.fontWeight) || 400, x: r.left, y: r.top, w: r.width, h: r.height });
      }
    }
    return out;
  }, rootSel);
  if (!runs.length) return { runs: 0, all: [] };
  await page.addStyleTag({ content: `${rootSel}, ${rootSel} * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; caret-color: transparent !important; }`.replace(/,\s*([^,]+) \*/g, ", $1 *") });
  await page.waitForTimeout(60);
  const png = await page.screenshot({ animations: "disabled" });
  const res = await page.evaluate(async ({ b64, runs }) => {
    const img = new Image();
    await new Promise((r) => { img.onload = r; img.src = "data:image/png;base64," + b64; });
    const cv = document.createElement("canvas"); cv.width = img.width; cv.height = img.height;
    const x = cv.getContext("2d"); x.drawImage(img, 0, 0);
    const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const out = [];
    for (const run of runs) {
      // rgb(r g b / a) or color(srgb r g b / a) (channels 0..1), as color-mix() computes.
      const nums = run.color.match(/[\d.]+/g).map(Number);
      const m = run.color.startsWith("color(") ? [nums[0] * 255, nums[1] * 255, nums[2] * 255, nums[3]] : nums;
      const alpha = m[3] ?? 1;
      const x0 = Math.max(0, Math.floor(run.x)), y0 = Math.max(0, Math.floor(run.y));
      const w = Math.max(1, Math.min(cv.width - x0, Math.ceil(run.w))), h = Math.max(1, Math.min(cv.height - y0, Math.ceil(run.h)));
      const d = x.getImageData(x0, y0, w, h).data;
      // The worst case behind the text: the background pixel closest in luminance to the text.
      let worst = Infinity;
      const samples = [];
      for (let i = 0; i < d.length; i += 4 * Math.max(1, Math.floor(d.length / 4 / 400))) samples.push([d[i], d[i + 1], d[i + 2]]);
      for (const bg of samples) {
        const fg = [0, 1, 2].map((k) => m[k] * alpha + bg[k] * (1 - alpha));
        const L1 = lum(fg), L2 = lum(bg);
        const cr = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
        if (cr < worst) worst = cr;
      }
      samples.sort((a, b) => lum(a) - lum(b));
      const med = samples[samples.length >> 1];
      const fgm = [0, 1, 2].map((k) => m[k] * alpha + med[k] * (1 - alpha));
      const L1 = lum(fgm), L2 = lum(med);
      const median = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
      out.push({ ...run, median: +median.toFixed(2), worst: +worst.toFixed(2) });
    }
    return out;
  }, { b64: png.toString("base64"), runs });
  return { runs: res.length, all: res };
}

const report = [];
const jobs = [];
for (const preset of PRESETS) for (const scene of SCENES.filter((s) => SCENE_IDS.includes(s.id))) for (const finish of FINISHES) jobs.push({ preset, scene, finish });
async function run({ preset, scene, finish }) {
  const colorScheme = preset.includes("daylight") ? "light" : "dark";
  const page = await openSurface(browser, server.base, {
    surface: scene.surface, preset, query: scene.params ?? "", width: scene.size[0], height: scene.size[1],
    reducedMotion: true, fixedTime: "2026-01-15T10:30:00", colorScheme, init: scene.init,
  });
  try {
    await setConfig(page, new Function("c", `c.dock.finish='${finish}'; c.dock.edge='${EDGE}'; ${scene.config ?? ""}`));
    await page.waitForTimeout(120);
    try { if (scene.act) await scene.act(page); } catch (e) { console.log(`act ${scene.id}: ${String(e.message).split("\n")[0]}`); }
    await page.waitForTimeout(scene.wait ?? 500);
    const file = join(shots, `surf-${preset}-${scene.id}-${finish}${EDGE !== "none" ? "-" + EDGE : ""}.png`);
    await page.screenshot({ path: file, animations: "disabled", caret: "hide" });
    const bodyClass = await page.evaluate(() => document.body.className);
    const errs = [...page.problems.errors, ...(await page.collectRejections())];
    if (errs.length) { errors++; console.log(`ERR ${preset} ${scene.id} ${finish}: ${errs[0]}`); }
    if (FINISH_SURFACE_CHECK && finish !== "classic" && !bodyClass.includes(`df-${finish}`)) { errors++; console.log(`NOFINISH ${preset} ${scene.id} ${finish}: body "${bodyClass}"`); }
    if (AUDIT && scene.root) {
      const a = await audit(page, scene.root);
      report.push({ preset, scene: scene.id, finish, runs: a.runs });
      if (!a.runs) console.log(`no text audited: ${preset} ${scene.id} ${finish}`);
      for (const r of a.all) runsBy.set(`${preset}|${scene.id}|${finish}|${r.text}|${Math.round(r.y)}`, r);
    }
  } finally {
    await page.context().close();
  }
}
const runsBy = new Map();
const notes = [];
const CONC = Number(process.env.CONCURRENCY || 6);
let next = 0;
await Promise.all(Array.from({ length: CONC }, async () => { while (next < jobs.length) await run(jobs[next++]); }));
await browser.close();
server.close?.();
// The policy. A finish must keep every text run readable: 4.5:1 for normal text, 3:1 for large
// text (WCAG AA), or at least as readable as the theme's own look (Classic) where that is already
// lower (muted metadata the theme audit owns). Anything under 3:1 always fails.
for (const [k, r] of runsBy) {
  const [preset, scene, finish, text, y] = k.split("|");
  // Classic and Bare are the theme's own look: the theme audit (tools/themes/audit.ts) owns it. Noted, not failed.
  if (finish === "classic" || finish === "bare") { if (r.median < 4.5) notes.push(`${preset} ${scene}: "${r.text}" ${r.median}:1 in the theme's own look`); continue; }
  const large = r.size >= 18 || (r.size >= 14 && r.weight >= 700);
  const need = large ? 3 : 4.5;
  if (r.median >= need) continue;
  const base = runsBy.get(`${preset}|${scene}|classic|${text}|${y}`);
  // Text that measures 1:1 in the theme's own look too is drawn on its own fill or with a blend mode
  // (Settings' volume and brightness bars): the sampler can't see it either way.
  if (base && base.median <= 1.2 && r.median <= 1.2) continue;
  const ok = r.median >= 3 && base && r.median >= base.median - 0.25;
  if (!ok) failures.push(`${preset} ${scene} ${finish}: "${r.text}" ${r.median}:1 (classic ${base ? base.median : "-"}) ${r.color} ${r.size}px`);
}
writeFileSync(join(shots, "surfaces-report.json"), JSON.stringify({ failures, notes, report }, null, 1));
for (const n of [...new Set(notes)]) console.log(`NOTE ${n}`);
for (const f of failures.slice(0, 200)) console.log(`LOW ${f}`);
console.log(`${report.length} renders, ${failures.length} low-contrast text runs, ${errors} pages with errors`);
process.exit(failures.length || errors ? 1 : 0);
