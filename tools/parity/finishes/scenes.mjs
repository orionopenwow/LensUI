// The desktop's flyouts and menus, for the flyout-finish rig (surfaces.mjs) and its goldens.
// `root` is the flyout's panel (what the contrast audit reads); `act` opens it in the harness.
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const ts = readFileSync(join(here, "../../../src/dock/finishes.ts"), "utf8");
const block = ts.slice(ts.indexOf("export const DOCK_FINISHES"), ts.indexOf("] as const;"));
/** Every Dock finish id, in picker order (read from src/dock/finishes.ts). */
export const DOCK_FINISH_IDS = [...block.matchAll(/\{ id: "([a-z-]+)"/g)].map((m) => m[1]);

export const SCENES = [
  { id: "dock-menu", surface: "dock", size: [1366, 640], root: ".dock-ctx-menu", act: (p) => p.locator(".dock-item >> nth=3").click({ button: "right", force: true }) },
  { id: "dock-hover", surface: "dock", size: [1366, 640], root: ".dock-hover-card", act: (p) => p.locator(".dock-item >> nth=3").hover({ force: true }) },
  { id: "topbar", surface: "topbar", size: [1366, 34], root: ".topbar" },
  { id: "qs-top", surface: "quicksettings", size: [404, 580], root: ".qs-panel" },
  { id: "qs-dock", surface: "quicksettings", size: [404, 580], root: ".qs-panel", act: (p) => p.evaluate(() => window.__lensEmit("lens://qs-tab", { tab: "quick", anchor: "bottom-right" })) },
  { id: "launcher", surface: "launcher", size: [780, 640], root: ".ln-shell" },
  { id: "palette", surface: "palette", size: [660, 460], root: ".pal-shell", act: (p) => p.evaluate(() => window.__lensEmit("lens://palette-query", "spo")) },
  { id: "widgets", surface: "widgets", size: [360, 680], root: ".lens-flyout-host" },
  { id: "notifications", surface: "notifications", size: [364, 420], root: ".nt-toast", act: (p) => p.evaluate(() => window.__lensEmit("lens://notification", { id: "n1", title: "Build finished", body: "Lens 0.6 built in 4 min 12 s. Restart to update.", appName: "Lens", actions: [{ id: "restart", label: "Restart" }] })) },
  { id: "desktop-tab", surface: "desktopfolder", size: [420, 640], params: "dfitems=1", root: ".df-tab" },
  { id: "desktop", surface: "desktopfolder", size: [420, 640], params: "dfitems=1", root: ".dfo-panel", act: (p) => p.locator(".df-tab").click(), wait: 900 },
  { id: "overview", surface: "overview", size: [1120, 700], root: ".ov-shell" },
  { id: "command", surface: "command", size: [376, 456], root: ".mini", act: (p) => p.evaluate(() => window.__lensEmit("lens://command/open", { layout: "mini" })) },
  { id: "magic", surface: "magic", size: [420, 560], root: ".magic", act: (p) => p.evaluate(() => window.__lensEmit("lens://magic/open", { seq: 1, x: 10, y: 10, flippedX: false, flippedY: false, monitor: 0, via: "mouse", resolveMs: 3, atMs: Date.now(), targets: [{ kind: "selection", label: "Selected text", app: "Notepad", window: 1, text: "Meet at the station at 6", url: null, path: null, bounds: null, detail: "24 characters", id: null }] })) },
  { id: "magicsearch", surface: "magicsearch", size: [420, 520], root: ".msearch" },
  { id: "selection", surface: "bubble", size: [520, 88], root: ".sbar" },
  { id: "lensmagic", surface: "lensmagic", size: [420, 620], params: "magicapp=browser", root: ".lmg" },
  { id: "magicstart", surface: "magicstart", size: [640, 560], params: "magic=startButton", root: ".mstart-window > .mstart" },
  { id: "edgeshelf", surface: "edgeshelf", size: [360, 560], root: ".edge-panel", act: (p) => p.locator(".edge-tab").first().click({ force: true }), wait: 800 },
  { id: "sizeflyout", surface: "sizeflyout", size: [380, 330], root: ".szf", act: (p) => p.evaluate(() => window.__lensEmit("lens://sizeflyout/open", { seq: 1, hwnd: 1, title: "Notes", app: "Notepad", aspect: 16 / 9, sizes: [[1280, 720], [1600, 900], [1920, 1080]], monitors: [{ number: 1, x: 0, y: 0, w: 1920, h: 1080, current: true }, { number: 2, x: 1920, y: 0, w: 1920, h: 1080, current: false }], layouts: [["left", "Left half", [0, 0, 0.5, 1]], ["right", "Right half", [0.5, 0, 0.5, 1]], ["max", "Maximise", [0, 0, 1, 1]], ["tl", "Top left", [0, 0, 0.5, 0.5]], ["center", "Centre", [0.15, 0.1, 0.7, 0.8]]].map(([id, label, frac]) => ({ id, label, frac })) })) },
  // Lens's own windows wear the finish too (Settings, the apps).
  { id: "settings", surface: "settings", size: [1024, 700], root: ".cc-shell" },
  { id: "settings-theme", surface: "settings", size: [1024, 700], root: ".cc-shell", act: (p) => p.locator(".cc-nav-btn").filter({ hasText: /Appearance/ }).first().click(), wait: 900 },
  { id: "settings-dock", surface: "settings", size: [1024, 700], root: ".cc-shell", act: (p) => p.locator(".cc-nav-btn").filter({ hasText: /Dock/ }).first().click(), wait: 900 },
  { id: "apps", surface: "apps", size: [1000, 700], root: ".lens-app-shell" },
  { id: "dashboard", surface: "dashboard", size: [1000, 700], root: ".mdb-window" },
  { id: "cleaner", surface: "cleaner", size: [1000, 700], root: ".cl-app" },
  { id: "browser", surface: "browser", size: [1280, 800], root: ".lb-root" },
];
