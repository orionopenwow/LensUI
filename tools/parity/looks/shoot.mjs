// Theme looks parity (docs/THEME_LOOKS.md): every look from the website's "Looks people build" gallery,
// built as a real Lens theme, side by side with its gallery art.
//
// For each look it draws a Lens desk at 1366×768 from the real surfaces wearing the theme: the look's
// Backdrop Lab wallpaper, the Top Bar, the Dock (in the style the look was drawn with), Settings,
// Quick settings and a Lens app window. Then it puts the desk beside the gallery scene
// (docs/site/js/themescenes.js) and writes:
//   shots/<id>-desk.png      the Lens desk
//   shots/<id>-parity.png    gallery art | Lens desk
//   shots/looks-sheet-<n>.png  four looks per sheet, for review
//
//   node tools/robust/build.mjs && node tools/parity/backdrop/build.mjs && node tools/parity/looks/shoot.mjs
//   LOOKS_ONLY=look-phosphor,look-bevel-95   a subset
// Env: ROBUST_PLAYWRIGHT / PARITY_PLAYWRIGHT (path to a playwright module).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { serve, launch, openSurface, setConfig } from "../../robust/lib.mjs";
import { loadLookPacks, lookConfig, lookDockConfig } from "./config.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");
const shots = process.env.LOOKS_OUT || join(here, "shots");
mkdirSync(shots, { recursive: true });

// The packs and the gallery scenes, read from source so the rig can't drift from either.
const LOOK_PACKS = await loadLookPacks();
const { SCENES, SCENE_BASE_CSS, sceneHTML } = await import(pathToFileURL(join(root, "docs/site/js/themescenes.js")).href);
/** The gallery scene each look was made from (docs/site/js/themescenes.js names its theme look in `pack`). */
const sceneFor = (id) => SCENES.find((s) => s.pack === id)?.id;

const ONLY = (process.env.LOOKS_ONLY || "").split(",").filter(Boolean);
const packs = LOOK_PACKS.filter((p) => !ONLY.length || ONLY.includes(p.id));
const W = 1366, H = 768;

const robust = await serve();
const backdrop = await serve([join(root, "tools/parity/backdrop/out")]);
const browser = await launch();
const b64 = (buf) => `data:image/png;base64,${buf.toString("base64")}`;

/** One surface wearing the pack, as a transparent PNG. */
async function surface(pack, name, { width, height, query = "", config, after } = {}) {
  const page = await openSurface(browser, robust.base, { surface: name, preset: pack.id, width, height, query, reducedMotion: true, fixedTime: "2026-12-01T16:20:00", settle: 700 });
  // Apply the whole look the way Settings does (font, glass, blur), the Dock finish the card offers, plus any extra state.
  await setConfig(page, new Function("c", lookConfig(pack) + lookDockConfig(pack) + (config || "")));
  await page.waitForTimeout(350);
  if (after) await after(page);
  await page.waitForTimeout(150);
  const buf = await page.screenshot({ omitBackground: true });
  if (page.problems.errors.length) console.warn(`[looks] ${pack.id} ${name}:`, page.problems.errors.slice(0, 3).join(" | "));
  await page.context().close();
  return buf;
}

async function wallpaper(pack) {
  const id = pack.look?.wallpaper;
  if (!id) return null;
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  const page = await ctx.newPage();
  await page.goto(`${backdrop.base}/index.html?scene=frame&id=${encodeURIComponent(id)}&w=${W}&h=${H}&t=4`);
  await page.waitForFunction(() => window.result, null, { timeout: 15000 }).catch(() => {});
  const buf = await page.screenshot();
  await ctx.close();
  return buf;
}

async function scene(id) {
  const s = SCENES.find((x) => x.id === id);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.setContent(`<style>body{margin:0}${SCENE_BASE_CSS}${s.css} .tsc *{animation-play-state:paused!important}</style>${sceneHTML(s)}`);
  await page.waitForTimeout(150);
  const buf = await page.screenshot();
  await ctx.close();
  return buf;
}

async function compose(path, html, width, height) {
  const ctx = await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  await page.setContent(`<!doctype html><html><body style="margin:0;width:${width}px;height:${height}px;overflow:hidden;position:relative;background:#111;font:600 15px system-ui,sans-serif">${html}</body></html>`);
  await page.waitForTimeout(100);
  const buf = await page.screenshot({ path });
  await ctx.close();
  return buf;
}

const dockStyle = (p) => (p.dockStyle === "slim" ? "floating" : p.dockStyle || "floating");
const results = [];
for (const pack of packs) {
  const t0 = Date.now();
  const [wall, art, topbar, dock, settings, qs, app] = await Promise.all([
    wallpaper(pack),
    scene(sceneFor(pack.id)),
    surface(pack, "topbar", { width: W, height: 34 }),
    surface(pack, "dock", { width: W, height: 300, config: `c.dock.style = ${JSON.stringify(dockStyle(pack))};` }),
    surface(pack, "settings", { width: 700, height: 470, after: async (pg) => { await pg.locator(".cc-nav-btn", { hasText: /Appearance/ }).first().click().catch(() => {}); await pg.waitForTimeout(300); } }),
    surface(pack, "quicksettings", { width: 360, height: 520 }),
    surface(pack, "coreapp", { width: 360, height: 470, query: "app=calculator" }),
  ]);
  const bg = wall ? `<img src="${b64(wall)}" style="position:absolute;inset:0;width:${W}px;height:${H}px">` : `<div style="position:absolute;inset:0;background:${pack.base}"></div>`;
  const layer = (buf, x, y, w, h) => `<img src="${b64(buf)}" style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px">`;
  const desk = await compose(join(shots, `${pack.id}-desk.png`),
    bg +
      layer(settings, 40, 70, 700, 470) +
      layer(app, 770, 120, 360, 470) +
      layer(qs, W - 360, 34, 360, 520) +
      layer(dock, 0, H - 300, W, 300) +
      layer(topbar, 0, 0, W, 34),
    W, H);
  const label = (txt) => `<div style="position:absolute;left:12px;top:10px;padding:3px 9px;border-radius:6px;background:rgb(0 0 0/.7);color:#fff">${txt}</div>`;
  await compose(join(shots, `${pack.id}-parity.png`),
    `<div style="position:absolute;left:0;top:0;width:1280px;height:720px;overflow:hidden"><img src="${b64(art)}" style="width:1280px;height:800px;margin-top:-40px">${label("Gallery art")}</div>` +
      `<div style="position:absolute;left:1290px;top:0;width:1280px;height:720px;overflow:hidden"><img src="${b64(desk)}" style="width:1280px;height:720px">${label(`Lens: ${pack.label}`)}</div>`,
    2570, 720);
  results.push(pack.id);
  console.log(`[looks] ${pack.id} ${Date.now() - t0} ms`);
}

// Review sheets: four looks per sheet, art and desk in pairs.
for (let i = 0; i < results.length; i += 4) {
  const ids = results.slice(i, i + 4);
  const html = ids
    .map((id, j) => `<img src="${b64(readFileSync(join(shots, `${id}-parity.png`)))}" style="position:absolute;left:0;top:${j * 362}px;width:1285px;height:360px">`)
    .join("");
  await compose(join(shots, `looks-sheet-${i / 4 + 1}.png`), html, 1285, ids.length * 362 - 2);
}
writeFileSync(join(shots, "index.json"), JSON.stringify(results, null, 2));
await browser.close();
robust.close();
backdrop.close();
console.log(`[looks] ${results.length} looks → ${shots}`);
