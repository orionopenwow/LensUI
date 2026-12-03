// Dock finishes screenshot matrix (docs/plans/dock-finishes-0.6.md › Parity).
//
//   node tools/robust/build.mjs && node tools/parity/finishes/shoot.mjs
//   FINISHES=brushed,neon  PRESETS=obsidian  SCENES=floating,taskbar   # subsets
//
// Renders the real Dock (the robust harness, Tauri mocked) wearing every finish, in each theme and
// scene (styles, edges, magnify, auto-hide, Settings picker), crops each shot to the Dock, and writes
// tools/parity/finishes/shots/sheet-<preset>.png contact sheets for screenshot review.
// Fails on any page error, an empty Dock, or a finish whose plate did not change from Classic.
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { serve, launch, openSurface, setConfig, here as robustDir } from "../../robust/lib.mjs";

const here = join(robustDir, "../parity/finishes");
const shots = join(here, "shots");
mkdirSync(shots, { recursive: true });

const src = readFileSync(join(robustDir, "../../src/dock/finishes.ts"), "utf8");
const ALL = [...src.matchAll(/\{ id: "([a-z]+)", label: "([^"]+)", family: "([a-z]+)"/g)].map((m) => ({ id: m[1], label: m[2], family: m[3] }));
const EDGES = [...src.slice(src.indexOf("DOCK_EDGES")).matchAll(/\{ id: "([a-z]+)", label: "([^"]+)", description/g)].map((m) => m[1]);
const only = (env, list) => (process.env[env] ? process.env[env].split(",") : list);
const FINISHES = ALL.filter((f) => only("FINISHES", ALL.map((x) => x.id)).includes(f.id));
const PRESETS = only("PRESETS", ["obsidian", "alabaster-daylight", "catppuccin-mocha"]);

/** Scenes: a config mutation run before the finish is applied, and optional pointer work. */
const SCENES = {
  floating: { cfg: "" },
  taskbar: { cfg: "c.dock.style='taskbar';" },
  islands: { cfg: "c.dock.style='islands';" },
  split: { cfg: "c.dock.style='split';" },
  left: { cfg: "c.dock.position='left';", w: 420, h: 760 },
  magnify: { cfg: "c.dock.magnification='classic';", hover: ".dock-item >> nth=4" },
  dpi150: { cfg: "", dpr: 1.5 },
};
const SCENE_LIST = only("SCENES", Object.keys(SCENES));

const server = await serve();
const browser = await launch();
let failed = 0;
const sheets = {};

for (const preset of PRESETS) {
  for (const scene of SCENE_LIST) {
    const sc = SCENES[scene];
    // Wide scenes only for the default theme; every theme gets the floating sweep.
    if (preset !== PRESETS[0] && scene !== "floating" && scene !== "taskbar") continue;
    const page = await openSurface(browser, server.base, {
      surface: "dock",
      preset,
      width: sc.w || 1366,
      height: sc.h || 640,
      reducedMotion: true,
      fixedTime: "2026-01-15T10:30:00",
      colorScheme: preset.includes("daylight") ? "light" : "dark",
      deviceScaleFactor: sc.dpr,
    });
    const pg = page;
    const plain = await pg.evaluate(() => getComputedStyle(document.querySelector(".dock-pill")).backgroundImage);
    for (const f of FINISHES) {
      await setConfig(pg, new Function("c", `${sc.cfg} c.dock.finish='${f.id}'; c.dock.edge='none';`));
      await pg.waitForTimeout(140);
      if (sc.hover) await pg.locator(sc.hover).hover({ force: true }).catch(() => {});
      await pg.waitForTimeout(sc.hover ? 300 : 60);
      const box = await pg.evaluate(() => {
        const els = [...document.querySelectorAll(".dock-pill, .dock-split-pill")];
        const r = els.map((e) => e.getBoundingClientRect()).filter((b) => b.width > 0);
        if (!r.length) return null;
        return { x: Math.min(...r.map((b) => b.left)), y: Math.min(...r.map((b) => b.top)), r: Math.max(...r.map((b) => b.right)), b: Math.max(...r.map((b) => b.bottom)) };
      });
      if (!box) { console.log(`FAIL ${preset} ${scene} ${f.id}: no Dock`); failed++; continue; }
      const vp = pg.viewportSize();
      const pad = 26;
      const clip = { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad - (sc.hover ? 40 : 0)) };
      clip.width = Math.min(vp.width, box.r + pad) - clip.x;
      clip.height = Math.min(vp.height, box.b + pad) - clip.y;
      const file = `${preset}-${scene}-${f.id}.png`;
      await pg.screenshot({ path: join(shots, file), clip });
      if (f.id !== "classic" && scene === "floating") {
        const bg = await pg.evaluate(() => {
          const p = document.querySelector(".dock-pill");
          const cs = getComputedStyle(p);
          return cs.backgroundImage + cs.backgroundColor + cs.boxShadow;
        });
        if (!bg || bg === plain) { console.log(`FAIL ${preset} ${f.id}: plate unchanged`); failed++; }
      }
      (sheets[`${preset}-${scene}`] ??= []).push({ file, label: f.label });
    }
    // Edges over Classic and one material finish, default theme only.
    if (scene === "floating" && preset === PRESETS[0]) {
      for (const fin of ["classic", "slate", "brushed"]) {
        for (const e of EDGES) {
          await setConfig(pg, new Function("c", `c.dock.finish='${fin}'; c.dock.edge='${e}';`));
          await pg.waitForTimeout(100);
          const el = pg.locator(".dock-pill");
          const file = `${preset}-edge-${fin}-${e}.png`;
          await el.screenshot({ path: join(shots, file) });
          (sheets[`${preset}-edges`] ??= []).push({ file, label: `${fin} / ${e}` });
        }
      }
    }
    const errs = page.problems.errors;
    if (errs.length) { console.log(`FAIL ${preset} ${scene}\n  ${errs.join("\n  ")}`); failed++; }
    else console.log(`ok   ${preset} ${scene} (${FINISHES.length} finishes)`);
    await page.context().close();
  }
}

// Contact sheets: one page per preset/scene, labelled, for screenshot review.
for (const [name, items] of Object.entries(sheets)) {
  const html = `<!doctype html><meta charset=utf-8><style>body{margin:0;padding:16px;background:#7d8590;font:12px Arial,sans-serif;color:#fff}
  .g{display:flex;flex-wrap:wrap;gap:10px}.c{background:linear-gradient(135deg,#3b4a6b,#a86b5a);padding:6px;border-radius:8px}
  .c img{display:block;max-width:${name.includes("left") ? 200 : 640}px}.c b{display:block;margin-top:4px;text-shadow:0 1px 2px #000}</style>
  <h3 style="margin:0 0 10px">${name}</h3><div class=g>${items
    .map((i) => `<div class=c><img src="data:image/png;base64,${readFileSync(join(shots, i.file)).toString("base64")}"><b>${i.label}</b></div>`)
    .join("")}</div>`;
  const p = await browser.newPage({ viewport: { width: 1400, height: 800 } });
  await p.setContent(html);
  await p.waitForTimeout(100);
  await p.screenshot({ path: join(shots, `sheet-${name}.png`), fullPage: true });
  await p.close();
}
writeFileSync(join(shots, "sheets.json"), JSON.stringify(Object.keys(sheets)));
await browser.close();
server.close();
console.log(failed ? `[finishes] ${failed} problem(s)` : "[finishes] all finishes rendered");
process.exit(failed ? 1 : 0);
