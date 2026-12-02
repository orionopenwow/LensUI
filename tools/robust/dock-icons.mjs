// Dock icons stay square, crisp and evenly spaced at every size (B-dock-icons, DESIGN.md §9).
// Small Dock icons used to look squeezed: the picture was 74 % of the tile (23.68 px in 34 px),
// drawn off the pixel grid from a fixed 32/48 px bitmap. This renders the real Dock with real
// bitmap-style icons (?icons=1, tools/robust/mock/core.ts: a rounded tile holding a magenta disc)
// and checks, for every pinned app:
//   tile    — square
//   picture — square, a whole number of CSS pixels, the size iconArt.ts promises, centred exactly
//   pixels  — the magenta disc really is round on screen (catches any squash from layout or scale)
//   fetch   — Lens asked Windows for the icon at least as big as it is drawn in device pixels
//   spacing — the gaps between neighbouring icons are all the same
// over every Dock style × icon size × edge, every finish and rim, and 100/125/150/200 % scale.
//
//   node tools/robust/build.mjs && node tools/robust/dock-icons.mjs
//   DOCK_ICONS_SHOTS=1   # also write a contact sheet of every render to tools/robust/out-icons/
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { serve, launch, openSurface, setConfig, here } from "./lib.mjs";

const STYLES = ["floating", "taskbar", "minimal", "split", "islands", "unified"];
const SIZES = [22, 28, 34, 40, 46, 52];
const FINISHES = [
  "matte", "classic", "paper", "slate", "navy", "plum", "frost", "shelf", "bare", "hairline", "daylight", "prism",
  "neon", "pods", "bezel", "clay", "tint", "gel", "brushed", "carbon", "grove", "saddle", "porcelain", "enamel",
];
const RIMS = ["none", "chamfer", "pillow", "trench", "groove", "razor"];
const SCALES = [1, 1.25, 1.5, 2];
const SHOTS = process.env.DOCK_ICONS_SHOTS === "1";
const outDir = join(here, "out-icons");
rmSync(outDir, { recursive: true, force: true });
if (SHOTS) mkdirSync(outDir, { recursive: true });

/** Same maths as src/dock/iconArt.ts (kept here so the check doesn't import app code). */
const artPx = (tile) => Math.max(12, Math.round(((tile - 2) * 0.74) / 2) * 2);

const cases = [];
for (const style of STYLES) for (const size of SIZES) for (const edge of ["bottom", "left"]) cases.push({ style, size, edge, finish: "matte", rim: "none", dpr: 1 });
for (const dpr of SCALES.slice(1)) for (const style of ["floating", "taskbar", "islands", "unified"]) for (const size of [22, 34, 52]) cases.push({ style, size, edge: "bottom", finish: "matte", rim: "none", dpr });
for (const finish of FINISHES) cases.push({ style: "floating", size: 28, edge: "bottom", finish, rim: "none", dpr: 1.25 });
for (const rim of RIMS.slice(1)) cases.push({ style: "floating", size: 28, edge: "bottom", finish: "classic", rim, dpr: 1.25 });
// A crowded Dock: the fit-to-screen squeeze picks the size, not the setting.
cases.push({ style: "floating", size: 52, edge: "bottom", finish: "matte", rim: "none", dpr: 1, pins: 30, width: 1280 });
cases.push({ style: "floating", size: 52, edge: "bottom", finish: "classic", rim: "none", dpr: 1.5, pins: 30, width: 1280 });

/** Runs in the page: geometry of every pinned app's tile and picture. */
function measure() {
  const out = [];
  for (const wrap of document.querySelectorAll(".dock-pill .dock-item-wrap[data-dock-pinned='true']")) {
    const tile = wrap.querySelector(".dock-item");
    const img = tile?.querySelector(":scope > img");
    if (!tile || !img) continue;
    const t = tile.getBoundingClientRect();
    const i = img.getBoundingClientRect();
    out.push({
      path: wrap.dataset.dockLaunchPath,
      tile: { x: t.left, y: t.top, w: t.width, h: t.height },
      img: { x: i.left, y: i.top, w: i.width, h: i.height },
      loaded: img.complete && img.naturalWidth > 0,
    });
  }
  return out;
}

/** Runs in the page: bounding box (device px) of the magenta disc in a PNG screenshot. */
async function discBox(b64) {
  const im = new Image();
  im.src = `data:image/png;base64,${b64}`;
  await im.decode();
  const c = document.createElement("canvas");
  c.width = im.width;
  c.height = im.height;
  const g = c.getContext("2d");
  g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const k = (y * c.width + x) * 4;
    if (d[k] > 190 && d[k + 1] < 90 && d[k + 2] > 190) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

const { base, close } = await serve();
const browser = await launch();
const failures = [];
let checked = 0;
const pages = new Map();

async function pageFor(dpr, width, height) {
  const k = `${dpr}|${width}|${height}`;
  if (!pages.has(k)) pages.set(k, await openSurface(browser, base, { surface: "dock", width, height, query: "icons=1", deviceScaleFactor: dpr }));
  return pages.get(k);
}

try {
  for (const c of cases) {
    const vertical = c.edge === "left";
    const width = c.width || (vertical ? 760 : 1920);
    const height = vertical ? 1080 : 760;
    const page = await pageFor(c.dpr, width, height);
    const id = `${c.style}-${c.size}-${c.edge}-${c.finish}-${c.rim}-${c.dpr}x${c.pins ? `-${c.pins}pins` : ""}`;
    await page.evaluate(() => (window.__lensCallLog.length = 0));
    await setConfig(page, new Function("c", `
      c.dock.style = ${JSON.stringify(c.style)};
      c.dock.position = ${JSON.stringify(c.edge)};
      c.dock.finish = ${JSON.stringify(c.finish)};
      c.dock.edge = ${JSON.stringify(c.rim)};
      c.dock.magnification = "off";
      c.dock.iconSize = ${c.size};
      c.dock.iconSizes = { ${JSON.stringify(c.style)}: ${c.size} };
      const want = ${c.pins || 0};
      if (want) {
        const base = c.dock.pinnedApps.slice();
        for (let i = 0; c.dock.pinnedApps.length < want && base.length; i++) {
          const a = base[i % base.length];
          c.dock.pinnedApps.push({ ...a, id: a.id + "-x" + i, path: a.path.replace(/(\\.exe)?$/i, "-" + i + "$1") });
        }
      }
    `));
    await page.waitForTimeout(450);
    await page.waitForFunction(() => [...document.querySelectorAll(".dock-pill .dock-item > img")].every((i) => i.complete), null, { timeout: 4000 }).catch(() => {});
    const items = await page.evaluate(measure);
    const fail = (msg) => failures.push(`${id}: ${msg}`);
    if (items.length < 3) {
      fail(`only ${items.length} pinned icons with pictures (mock icons missing?)`);
      continue;
    }
    // Ask sizes from this render's calls (the newest per path).
    const asked = await page.evaluate(() => {
      const m = {};
      for (const e of window.__lensCallLog) if (e.cmd === "get_icon_for_path") m[e.args.path] = e.args.size;
      return m;
    });
    const taskbarRow = c.style === "taskbar" && !vertical;
    const tile0 = items[0].tile.w;
    const expectArt = taskbarRow ? 24 : artPx(tile0);
    for (const [n, it] of items.entries()) {
      checked++;
      const { tile, img } = it;
      const at = `icon ${n + 1}`;
      if (Math.abs(tile.w - tile.h) > 0.5) fail(`${at} tile not square (${tile.w.toFixed(2)} × ${tile.h.toFixed(2)})`);
      if (Math.abs(img.w - img.h) > 0.01) fail(`${at} picture not square (${img.w.toFixed(2)} × ${img.h.toFixed(2)})`);
      if (Math.abs(img.w - Math.round(img.w)) > 0.01) fail(`${at} picture is ${img.w.toFixed(2)} px, not a whole pixel`);
      if (Math.abs(img.w - expectArt) > 0.01) fail(`${at} picture ${img.w.toFixed(2)} px, expected ${expectArt} px in a ${tile0} px tile`);
      const dl = img.x - tile.x, dr = tile.x + tile.w - (img.x + img.w);
      const dt = img.y - tile.y, db = tile.y + tile.h - (img.y + img.h);
      if (Math.abs(dl - dr) > 0.02 || Math.abs(dt - db) > 0.02) fail(`${at} picture off centre (${dl.toFixed(2)}/${dr.toFixed(2)} · ${dt.toFixed(2)}/${db.toFixed(2)})`);
      const want = Math.min(128, Math.ceil(img.w * c.dpr - 0.01));
      // Only renders that asked again carry a size; an icon kept from the same size isn't re-asked.
      if (it.path in asked && !(asked[it.path] >= want)) fail(`${at} fetched at ${asked[it.path]} px but drawn at ${want} device px`);
    }
    const anyAsk = Object.values(asked);
    if (!anyAsk.length && checked <= items.length) fail("no get_icon_for_path calls on the first render");
    // Pixels: the disc in the middle of each picture is round on screen (first, middle and last icon).
    for (const n of [0, Math.floor(items.length / 2), items.length - 1]) {
      const { img } = items[n];
      const shot = await page.screenshot({ clip: { x: img.x, y: img.y, width: img.w, height: img.h }, animations: "disabled" });
      const box = await page.evaluate(discBox, shot.toString("base64"));
      if (!box) fail(`icon ${n + 1}: no disc drawn`);
      else if (Math.abs(box.w - box.h) > 1) fail(`icon ${n + 1}: disc squashed on screen (${box.w} × ${box.h} device px)`);
    }
    // Spacing: neighbours along the Dock's axis are equally far apart (within half a pixel).
    const axis = vertical ? "y" : "x";
    const ext = vertical ? "h" : "w";
    const gaps = items.slice(1).map((it, k) => it.tile[axis] - (items[k].tile[axis] + items[k].tile[ext]));
    // Islands put pinned apps in one island; a divider or island break shows as one bigger gap.
    const sorted = gaps.slice().sort((a, b) => a - b);
    const typical = sorted[Math.floor(sorted.length / 2)];
    const uneven = gaps.filter((g) => Math.abs(g - typical) > 0.6 && g < typical + 6);
    if (uneven.length) fail(`uneven spacing: gaps ${gaps.map((g) => g.toFixed(1)).join(", ")}`);
    if (SHOTS) {
      const pill = await page.$(".dock-pill");
      if (pill) writeFileSync(join(outDir, `${id}.png`), await pill.screenshot());
    }
    const problems = page.problems.errors.splice(0);
    for (const p of problems) fail(p);
  }
} finally {
  for (const p of pages.values()) await p.context().close();
  await browser.close();
  close?.();
}

console.log(`[dock-icons] ${cases.length} renders, ${checked} icons checked`);
if (failures.length) {
  console.error(`[dock-icons] ${failures.length} problem(s):\n  ${failures.slice(0, 60).join("\n  ")}`);
  process.exit(1);
}
console.log("[dock-icons] every icon square, whole-pixel, centred, round on screen, fetched big enough and evenly spaced");
