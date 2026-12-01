// Feature test pass, part 1: every Settings control on the Dock & Bar page reaches the real Dock and
// Top Bar (docs/TESTING.md › Settings reach the desktop; manual list in DESIGN.md § Feature test pass).
//
// It clicks the real Settings page (Simple mode cards for the Dock, the full page for the Top Bar)
// the way a person does, then checks three things for every value:
//   1. the setting was saved (get_config),
//   2. the Dock / Top Bar page took it (classes and CSS variables on the real window),
//   3. the native window and the pill really moved (window rects from tools/e2e/desk.ps1).
// A control whose click changes nothing on the desktop fails here, even if the Settings page
// itself shows the new choice.
//
// Run on Windows after the E2E build (same setup as tests/e2e/run.mjs):
//   node tests/e2e/settings-apply.mjs          # E2E_ONLY=dock-edge,topbar-style for a subset
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { join, resolve } from "node:path";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { startLens, surfaces, page, invoke, setConfig, quit, sleep } from "./lens.mjs";

const root = resolve(import.meta.dirname, "../..");
const outDir = join(root, "tests/e2e/out");
mkdirSync(outDir, { recursive: true });
const ONLY = (process.env.E2E_ONLY || "").split(",").filter(Boolean);

// ---- desktop helper (real cursor, real window rects) ----------------------------------------
const desk = spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(root, "tools/e2e/desk.ps1")], { stdio: ["pipe", "pipe", "inherit"] });
const deskLines = createInterface({ input: desk.stdout });
const waiting = [];
deskLines.on("line", (l) => waiting.shift()?.(l));
function d(cmd) {
  return new Promise((res, rej) => {
    waiting.push((l) => {
      try { res(JSON.parse(l)); } catch { rej(new Error(`desk: ${l}`)); }
    });
    desk.stdin.write(cmd + "\n");
  });
}

const DOCK = "Lens Dock";
const BAR = "Lens Top Bar";
let SCREEN;

// ---- helpers ---------------------------------------------------------------------------------
/** Polls `check()` (returns null when fine, or a reason) until it passes or `ms` runs out. */
async function until(label, check, ms = 5000) {
  const t0 = Date.now();
  let why = "never checked";
  while (Date.now() - t0 <= ms) {
    try { why = await check(); } catch (e) { why = String(e.message || e).split("\n")[0]; }
    if (!why) return Date.now() - t0;
    await sleep(120);
  }
  throw new Error(`${label}: ${why} (after ${ms} ms)`);
}

/** The Settings window on the Dock & Bar page, in the given mode. */
async function settingsOnDock(s, mode) {
  await setConfig(s, (c) => { c.settingsMode = mode; });
  await invoke(surfaces(s).dock, "open_surface", { label: "settings" });
  let p = await page(s, "settings");
  await p.waitForLoadState("load").catch(() => {});
  await sleep(800);
  p = await page(s, "settings");
  await p.locator('.cc-nav-btn[data-page="dock"]').first().evaluate((el) => el.click());
  await until("Settings shows the Dock & Bar page", async () =>
    (await p.locator('.cc-nav-btn[data-page="dock"].active').count()) ? null : "nav did not switch", 4000);
  await sleep(400);
  return p;
}
/** Clicks through the DOM, so a window that is gliding in (or behind another) doesn't matter. */
const domClick = (loc) => loc.first().evaluate((el) => el.click());
/** Sets a range input the way a drag does (React listens for "input"). */
const setRange = (loc, v) =>
  loc.first().evaluate((el, value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, String(value));
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }, v);

const cfg = (s) => invoke(surfaces(s).dock, "get_config");
const stageClass = (s) => surfaces(s).dock.evaluate(() => document.querySelector(".dock-stage")?.className || "");

/** The pill(s) the Dock draws, in physical screen px (window rect + CSS rect × DPR). */
async function pillOnScreen(s) {
  const w = await d(`win ${DOCK}`);
  const r = await surfaces(s).dock.evaluate(() => {
    let l = Infinity, t = Infinity, rr = -Infinity, b = -Infinity;
    for (const el of document.querySelectorAll(".dock-pill, .dock-split-pill")) {
      const rc = el.getBoundingClientRect();
      if (rc.width === 0 || rc.height === 0) continue;
      l = Math.min(l, rc.left); t = Math.min(t, rc.top); rr = Math.max(rr, rc.right); b = Math.max(b, rc.bottom);
    }
    return Number.isFinite(l) ? { l, t, r: rr, b, dpr: window.devicePixelRatio || 1 } : null;
  });
  if (!w.found || !r) return null;
  return { l: Math.round(w.x + r.l * r.dpr), t: Math.round(w.y + r.t * r.dpr), r: Math.round(w.x + r.r * r.dpr), b: Math.round(w.y + r.b * r.dpr), win: w };
}

/** Null when the Dock (window strip and pill) sits on `edge` of the screen, else why not. */
async function dockOnEdge(s, edge) {
  const p = await pillOnScreen(s);
  if (!p) return "no Dock pill on screen";
  const S = SCREEN, w = p.win;
  const sr = S.x + S.w, sb = S.y + S.h;
  const off = p.l < S.x - 2 || p.t < S.y - 2 || p.r > sr + 2 || p.b > sb + 2;
  if (off) return `pill partly off screen ${JSON.stringify(p)} screen ${JSON.stringify(S)}`;
  const near = 90; // margin + flyout room inside the strip; the pill must hug the edge
  const ok = {
    bottom: w.w >= S.w - 4 && sb - p.b <= near + (sb - (w.y + w.h)),
    top: w.w >= S.w - 4 && p.t - S.y <= near + 60, // below the Top Bar
    // Side strips are the Dock depth wide (pill plus flyout room, 760 px), which is most of a
    // small screen: judge by the strip's anchor and the pill, which must stand upright at the edge.
    left: Math.abs(w.x - S.x) <= 2 && w.h < S.h && p.b - p.t > p.r - p.l && p.l - S.x <= near,
    right: Math.abs(w.x + w.w - sr) <= 2 && w.h < S.h && p.b - p.t > p.r - p.l && sr - p.r <= near,
  }[edge];
  return ok ? null : `Dock not on the ${edge} edge: window ${JSON.stringify({ x: w.x, y: w.y, w: w.w, h: w.h })} pill ${JSON.stringify({ l: p.l, t: p.t, r: p.r, b: p.b })}`;
}

async function dockPillHidden(s) {
  return surfaces(s).dock.evaluate(() => document.querySelector(".dock-pill")?.classList.contains("is-hidden") ?? null);
}
async function barShown(s) {
  const w = await d(`win ${BAR}`);
  const hidden = await surfaces(s).topbar?.evaluate(() => !!document.querySelector(".topbar-wrapper.is-hidden")).catch(() => null);
  return { shown: w.found && w.visible && hidden === false, w, hidden };
}
async function awayFromEdges() {
  await d(`move ${Math.round(SCREEN.x + SCREEN.w / 2)} ${Math.round(SCREEN.y + SCREEN.h / 2)}`);
}

// ---- scenarios ------------------------------------------------------------------------------
const EDGES = ["left", "right", "top", "bottom"];
const STYLES = ["floating", "slim", "taskbar", "studio", "minimal", "split", "islands", "unified"];

const SCENARIOS = [
  {
    id: "dock-edge",
    title: "Screen edge: every edge moves the real Dock there",
    async run(s) {
      const p = await settingsOnDock(s, "simple");
      for (const edge of EDGES) {
        await domClick(p.locator(`.ss-edges [role="radio"][aria-label="${edge}"]`));
        await until(`edge ${edge}: saved`, async () => ((await cfg(s)).dock.position === edge ? null : `position is ${(await cfg(s)).dock.position}`));
        await until(`edge ${edge}: Dock page`, async () => ((await stageClass(s)).includes(`dock-edge-${edge}`) ? null : `stage is "${await stageClass(s)}"`));
        await until(`edge ${edge}: on screen`, () => dockOnEdge(s, edge), 6000);
      }
    },
  },
  {
    id: "dock-edge-styles",
    title: "Screen edge × Dock style: every style lands on every edge",
    async run(s) {
      const p = await settingsOnDock(s, "simple");
      for (const style of STYLES) {
        await setConfig(s, (c) => { c.dock.style = style; });
        for (const edge of EDGES) {
          await domClick(p.locator(`.ss-edges [role="radio"][aria-label="${edge}"]`));
          await until(`${style} on ${edge}`, () => dockOnEdge(s, edge), 6000);
        }
      }
    },
  },
  {
    id: "dock-style",
    title: "Dock style: every card changes the real Dock",
    async run(s) {
      const p = await settingsOnDock(s, "simple");
      for (const [i, style] of STYLES.entries()) {
        await domClick(p.locator(".ss-docks .ss-dock").nth(i));
        await until(`style ${style}: saved`, async () => ((await cfg(s)).dock.style === style ? null : `style is ${(await cfg(s)).dock.style}`));
        await until(`style ${style}: Dock page`, async () => ((await stageClass(s)).includes(`dock-style-${style}`) ? null : `stage is "${await stageClass(s)}"`));
        if (style === "taskbar" || style === "studio") {
          await until(`style ${style}: full width`, async () => {
            const pl = await pillOnScreen(s);
            return pl && pl.r - pl.l >= SCREEN.w * 0.95 ? null : `bar is ${pl ? pl.r - pl.l : "missing"} px wide on a ${SCREEN.w} px screen`;
          }, 6000);
        }
        await until(`style ${style}: on screen`, () => dockOnEdge(s, "bottom"), 6000);
      }
    },
  },
  {
    id: "dock-style-live",
    title: "Dock style and finish change at once while the Dock is open (Settings joined to it, pointer on it)",
    async run(s) {
      await setConfig(s, (c) => { c.dock.style = "floating"; c.dock.finish = "classic"; c.dock.position = "bottom"; c.dock.autoHide = "never"; });
      // Settings opened from the Dock joins it: the Dock is "open" and busy the whole time.
      const p = await settingsOnDock(s, "simple");
      await sleep(600);
      const pill = await pillOnScreen(s);
      if (!pill) throw new Error("no Dock pill on screen");
      const rowY = Math.round((pill.t + pill.b) / 2);
      // The pointer rests on the pill, as when you hover the Dock with Settings up.
      await d(`move ${Math.round((pill.l + pill.r) / 2)} ${rowY}`);
      await sleep(500);
      // A strip of the real screen left of the floating pill: empty desktop for Floating, the bar
      // for Taskbar. The page can be right while the screen still shows the old Dock; this can't.
      const left = Math.max(SCREEN.x, pill.l - 220);
      const strip = () => d(`strip ${left} ${rowY} 200`);
      const before = await strip();
      const card = (i) => p.locator(".ss-docks .ss-dock").nth(i);
      const t0 = Date.now();
      await domClick(card(STYLES.indexOf("taskbar")));
      await until("Taskbar: Dock page", async () => ((await stageClass(s)).includes("dock-style-taskbar") ? null : `stage is "${await stageClass(s)}"`), 1500);
      await until("Taskbar: on the real screen", async () => {
        const now = await strip();
        return now.sig !== before.sig ? null : `screen left of the pill still shows the old Dock (mean ${now.mean})`;
      }, 1500);
      const taskbarMs = Date.now() - t0;
      await domClick(card(STYLES.indexOf("floating")));
      await until("Floating: Dock page", async () => ((await stageClass(s)).includes("dock-style-floating") ? null : `stage is "${await stageClass(s)}"`), 1500);
      await until("Floating: on the real screen", async () => {
        const now = await strip();
        return now.sig === before.sig ? null : `screen left of the pill still shows the bar (mean ${now.mean}, was ${before.mean})`;
      }, 1500);
      // Finish: the pill itself must repaint on screen.
      const pillStrip = () => d(`strip ${pill.l + 6} ${rowY} ${Math.max(8, Math.min(200, pill.r - pill.l - 12))}`);
      const pBefore = await pillStrip();
      await setConfig(s, (c) => { c.dock.finish = "charcoal"; });
      await until("Finish: Dock page", async () => ((await stageClass(s)).includes("df-charcoal") ? null : `stage is "${await stageClass(s)}"`), 1500);
      await until("Finish: on the real screen", async () => ((await pillStrip()).sig !== pBefore.sig ? null : "the pill on screen did not change"), 1500);
      console.log(`      taskbar on screen ${taskbarMs} ms after the click`);
    },
  },
  {
    id: "dock-size",
    title: "Size: the slider resizes the real Dock icons",
    async run(s) {
      await setConfig(s, (c) => { c.dock.style = "floating"; c.dock.iconSizes = {}; });
      const p = await settingsOnDock(s, "simple");
      const slider = p.locator('.ss-size input[type="range"]');
      const thick = async () => { const pl = await pillOnScreen(s); return pl ? pl.b - pl.t : 0; };
      const sizes = {};
      for (const v of [32, 54, 40]) {
        await setRange(slider, v);
        await until(`size ${v}: saved`, async () => ((await cfg(s)).dock.iconSize === v ? null : `iconSize is ${(await cfg(s)).dock.iconSize}`));
        await until(`size ${v}: Dock page`, async () => {
          const css = await surfaces(s).dock.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--dock-icon-size").trim());
          return css === `${v}px` ? null : `--dock-icon-size is "${css}"`;
        });
        await sleep(700);
        sizes[v] = await thick();
      }
      if (!(sizes[54] > sizes[32] + 10)) throw new Error(`the pill did not grow with the icons: ${JSON.stringify(sizes)} px tall`);
    },
  },
  {
    id: "dock-autohide",
    title: "Auto-hide: Always hides the real Dock, Never keeps it up",
    async run(s) {
      for (const [id, label, wantHidden] of [["always", "Always", true], ["never", "Never", false]]) {
        const p = await settingsOnDock(s, "simple");
        await domClick(p.locator('[role="radiogroup"][aria-label="Dock auto-hide"] [role="radio"]').filter({ hasText: label }));
        await until(`auto-hide ${id}: saved`, async () => ((await cfg(s)).dock.autoHide === id ? null : `autoHide is ${(await cfg(s)).dock.autoHide}`));
        // An open Settings window rightly holds the Dock up: close it and move away.
        await invoke(surfaces(s).dock, "hide_surface", { label: "settings" });
        await awayFromEdges();
        await until(`auto-hide ${id}: Dock ${wantHidden ? "hidden" : "shown"}`, async () => {
          const h = await dockPillHidden(s);
          return h === wantHidden ? null : `pill hidden=${h}`;
        }, 5000);
      }
    },
  },
  {
    id: "topbar-enable",
    title: "Top Bar on/off hides and shows the real bar",
    async run(s) {
      await setConfig(s, (c) => { c.topBar.autoHide = "never"; });
      const p = await settingsOnDock(s, "advanced");
      const sw = p.locator('[role="switch"][aria-label="Enable Top Bar"]');
      for (const want of [false, true]) {
        await domClick(sw);
        await until(`Top Bar ${want ? "on" : "off"}: saved`, async () => ((await cfg(s)).topBar.enabled === want ? null : `enabled is ${(await cfg(s)).topBar.enabled}`));
        await until(`Top Bar ${want ? "on" : "off"}: window`, async () => {
          const w = await d(`win ${BAR}`);
          return !!(w.found && w.visible) === want ? null : `window ${JSON.stringify(w)}`;
        }, 5000);
      }
    },
  },
  {
    id: "topbar-style",
    title: "Bar style: Full width and Floating pill resize the real bar",
    async run(s) {
      await setConfig(s, (c) => { c.topBar.enabled = true; c.topBar.autoHide = "never"; });
      const p = await settingsOnDock(s, "advanced");
      const group = p.locator('[role="radiogroup"][aria-label="Top Bar style"] [role="radio"]');
      const heights = {};
      for (const [label, floating] of [["Floating pill", true], ["Full width", false]]) {
        await domClick(group.filter({ hasText: label }));
        await until(`${label}: saved`, async () => (!!(await cfg(s)).topBar.floating === floating ? null : `floating is ${(await cfg(s)).topBar.floating}`));
        await sleep(600);
        heights[label] = (await d(`win ${BAR}`)).h;
      }
      if (!(heights["Floating pill"] > heights["Full width"])) throw new Error(`the bar window did not change: ${JSON.stringify(heights)}`);
    },
  },
  {
    id: "topbar-autohide",
    title: "Top Bar auto-hide: Always hide hides the real bar, Always show keeps it",
    async run(s) {
      await setConfig(s, (c) => { c.topBar.enabled = true; });
      for (const [id, label, wantShown] of [["always", "Always hide", false], ["never", "Always show", true]]) {
        const p = await settingsOnDock(s, "advanced");
        await domClick(p.locator('[role="radiogroup"][aria-label="Top Bar auto-hide"] [role="radio"]').filter({ hasText: label }));
        await until(`bar ${id}: saved`, async () => ((await cfg(s)).topBar.autoHide === id ? null : `autoHide is ${(await cfg(s)).topBar.autoHide}`));
        await invoke(surfaces(s).dock, "hide_surface", { label: "settings" });
        await awayFromEdges();
        await until(`bar ${id}: ${wantShown ? "shown" : "hidden"}`, async () => {
          const st = await barShown(s);
          return st.shown === wantShown ? null : JSON.stringify(st);
        }, 5000);
      }
    },
  },
];

// ---- run ------------------------------------------------------------------------------------
const results = [];
SCREEN = await d("screen");
let s;
try {
  s = await startLens();
  await page(s, "dock");
  await page(s, "topbar");
  const t0Built = Date.now();
  while (!s.logs.join("").includes("Start-up windows") && Date.now() - t0Built < 90000) await sleep(250);
  await sleep(1500);
  // Finish first-run setup so its window doesn't sit over Settings (same markers as autohide.mjs).
  const appVersion = JSON.parse(readFileSync(join(root, "src-tauri/tauri.conf.json"), "utf8")).version;
  await setConfig(s, (c) => {
    c.onboardingCompleted = true;
    c.setupSeenVersion = appVersion;
    c.dock.autoHide = "never";
    c.dock.position = "bottom";
    c.dock.style = "floating";
  });
  for (const f of ["settings", "apps", "setup"]) await invoke(surfaces(s).dock, "hide_surface", { label: f }).catch(() => {});
  await sleep(800);
  const original = await cfg(s);
  for (const sc of SCENARIOS) {
    if (ONLY.length && !ONLY.includes(sc.id)) continue;
    const t0 = Date.now();
    try {
      await sc.run(s);
      results.push({ id: sc.id, title: sc.title, status: "pass", ms: Date.now() - t0 });
      console.log(`ok   ${sc.id}: ${sc.title}`);
    } catch (e) {
      results.push({ id: sc.id, title: sc.title, status: "fail", ms: Date.now() - t0, error: String(e.message || e) });
      console.log(`FAIL ${sc.id}: ${sc.title}\n      ${String(e.message || e).replace(/\n/g, "\n      ")}`);
      await surfaces(s).dock?.screenshot({ path: join(outDir, `settings-apply-${sc.id}-dock.png`) }).catch(() => {});
      await surfaces(s).settings?.screenshot({ path: join(outDir, `settings-apply-${sc.id}-settings.png`) }).catch(() => {});
      const tail = s.logs.join("").split("\n").filter((l) => /Dock|TopBar|place|save/i.test(l)).slice(-10);
      if (tail.length) console.log("      Lens said:\n        " + tail.join("\n        "));
    } finally {
      await invoke(surfaces(s).dock, "save_config_cmd", { newConfig: original }).catch(() => {});
      await invoke(surfaces(s).dock, "hide_surface", { label: "settings" }).catch(() => {});
      await sleep(600);
    }
  }
} catch (e) {
  results.push({ id: "session", status: "fail", error: String(e.stack || e) });
  console.log(`FAIL session: ${e.stack || e}`);
} finally {
  if (s) await quit(s);
  desk.stdin.end();
}
writeFileSync(join(outDir, "settings-apply.json"), JSON.stringify(results, null, 2));
const failed = results.filter((r) => r.status === "fail");
console.log(`[settings-apply] ${results.length - failed.length}/${results.length} scenarios passed`);
process.exit(failed.length ? 1 : 0);
