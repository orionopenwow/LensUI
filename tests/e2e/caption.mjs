// Window buttons on real windows (docs/WINDOW_STYLING.md, "Lens sets the colour, then paints").
//
// Starts the E2E build of Lens with window buttons on, opens real apps on the Windows runner
// (classic apps, Chrome, Edge and Firefox in light, dark and private windows, VS Code when the job
// installed it) and checks, active and inactive:
//   1. Visual: every app gets Lens's buttons, and every overlay on screen matches the real title
//      bar beside it on every row: its background differs by at most 2 per channel (no strip, no
//      lines, no missing border).
//   2. Function: the real cursor clicks each dot: yellow minimises, green maximises and green
//      again restores, red closes the window.
// Writes tests/e2e/out/caption-report.json and a screenshot of every failure.
//
// Run on Windows after the E2E build: node tests/e2e/caption.mjs
import { spawn, execFileSync } from "node:child_process";
import { createInterface } from "node:readline";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { startLens, page, setConfig, quit, sleep } from "./lens.mjs";

const root = resolve(import.meta.dirname, "../..");
const outDir = join(root, "tests/e2e/out");
mkdirSync(outDir, { recursive: true });
const TOL = 2;
const SAMPLE_MS = 2500; // per app per state
const APPEAR_MS = 3000; // a classic app's buttons appear within this

function helper() {
  const p = spawn("powershell", ["-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-File", join(root, "tools/e2e/caption.ps1")], { stdio: ["pipe", "pipe", "inherit"] });
  const lines = createInterface({ input: p.stdout });
  const waiting = [];
  lines.on("line", (l) => waiting.shift()?.(l));
  const call = (cmd) =>
    new Promise((res, rej) => {
      waiting.push((l) => {
        try {
          const v = JSON.parse(l);
          v.error ? rej(new Error(`caption.ps1 ${cmd}: ${v.error}`)) : res(v);
        } catch {
          rej(new Error(`caption.ps1: ${l}`));
        }
      });
      p.stdin.write(cmd + "\n");
    });
  call.close = () => { try { p.stdin.end(); p.kill(); } catch {} };
  return call;
}

const pf = process.env["ProgramFiles"] || "C:\\Program Files";
const pf86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
const first = (...paths) => paths.find((p) => existsSync(p));
const profile = () => mkdtempSync(join(tmpdir(), "lens-cap-"));

const chromium = (extra = []) => () => ["--no-first-run", "--no-default-browser-check", `--user-data-dir=${profile()}`, ...extra, "--new-window", "about:blank"];
const chromeExe = first(join(pf, "Google/Chrome/Application/chrome.exe"), join(pf86, "Google/Chrome/Application/chrome.exe"));
const edgeExe = first(join(pf86, "Microsoft/Edge/Application/msedge.exe"), join(pf, "Microsoft/Edge/Application/msedge.exe"));
const firefoxExe = first(join(pf, "Mozilla Firefox/firefox.exe"), join(pf86, "Mozilla Firefox/firefox.exe"));
const codeExe = process.env.CODE_EXE && existsSync(process.env.CODE_EXE) ? process.env.CODE_EXE : null;
// [name, exe, args, window class to find it by (apps that hand off to another process), image to end]
const APPS = [
  ["Notepad", "notepad.exe", [], null, null],
  ["Registry Editor", "regedit.exe", [], null, "regedit.exe"],
  ["Console", "conhost.exe", ["cmd.exe", "/k", "title Lens caption test"], "ConsoleWindowClass", null],
  ["System Information", "msinfo32.exe", [], null, "msinfo32.exe"],
  ["Chrome", chromeExe, chromium(), "Chrome_WidgetWin_1", "chrome.exe"],
  ["Chrome dark", chromeExe, chromium(["--force-dark-mode", "--enable-features=WebUIDarkMode"]), "Chrome_WidgetWin_1", "chrome.exe"],
  ["Chrome incognito", chromeExe, chromium(["--incognito"]), "Chrome_WidgetWin_1", "chrome.exe"],
  ["Edge", edgeExe, chromium(), "Chrome_WidgetWin_1", "msedge.exe"],
  ["Edge InPrivate", edgeExe, chromium(["--inprivate"]), "Chrome_WidgetWin_1", "msedge.exe"],
  ["Firefox", firefoxExe, () => ["-new-instance", "-profile", profile(), "about:blank"], "MozillaWindowClass", "firefox.exe"],
  ["Firefox private", firefoxExe, () => ["-new-instance", "-profile", profile(), "-private-window", "about:blank"], "MozillaWindowClass", "firefox.exe"],
  ["VS Code", codeExe, () => ["--new-window", "--user-data-dir", profile(), "--extensions-dir", profile(), "--disable-workspace-trust"], "Chrome_WidgetWin_1", "Code.exe"],
];

const results = [];
const failures = [];
const fail = (msg) => { failures.push(msg); console.log(`FAIL ${msg}`); };

const h = helper();
let s;
let anchor; // a second window to make the app under test inactive
try {
  s = await startLens();
  await page(s, "dock");
  await setConfig(s, (cfg) => {
    cfg.windowControls = { ...cfg.windowControls, enabled: true, customTitleBars: true, position: "top-right", order: "yellow-green-red" };
  });
  await sleep(1500);

  // The anchor: a Notepad in the lower half, so the app under test can lose focus to it.
  const anchorProc = spawn("notepad.exe", [], { detached: true, stdio: "ignore" });
  for (let i = 0; i < 40 && !anchor; i++) { anchor = (await h(`find ${anchorProc.pid}`)).hwnd || undefined; if (!anchor) await sleep(250); }
  if (anchor) await h(`place ${anchor} 120 470 620 220`);

  const overlayOf = async (win) => (await h("scan")).overlays.find((o) => o.target === win);
  const waitState = async (win, ok, ms) => {
    let st;
    for (let t0 = Date.now(); Date.now() - t0 < ms; await sleep(100)) { st = await h(`state ${win}`); if (ok(st)) return st; }
    return null;
  };
  const waitOverlay = async (win, ms) => {
    for (let t0 = Date.now(); Date.now() - t0 < ms; await sleep(120)) { const o = await overlayOf(win); if (o) return o; }
    return null;
  };
  // A dot's centre on screen (caption_paint::button_centres: 58, 38 and 18 px in from the right
  // edge at 96 DPI; order yellow, green, red).
  const dot = (o, dpi, k) => ({ x: Math.round(o.x + o.w - [58, 38, 18][k] * (dpi / 96)), y: Math.round(o.y + o.h / 2) });

  for (const [name, exe, argsOrFn, cls, image] of APPS) {
    if (!exe) { console.log(`skip ${name}: not installed on this runner`); results.push({ name, skipped: true }); continue; }
    const args = typeof argsOrFn === "function" ? argsOrFn() : argsOrFn;
    const proc = spawn(exe, args, { detached: true, stdio: "ignore" });
    let win = 0;
    for (let t0 = Date.now(); !win && Date.now() - t0 < 25000; await sleep(300)) {
      win = (await h(`find ${proc.pid}`)).hwnd || (cls ? (await h(`findclass ${cls}`)).hwnd : 0);
    }
    if (!win) { fail(`${name}: its window never appeared`); continue; }
    await h(`place ${win} 120 60 760 380`);
    await sleep(600);
    const info = await h(`info ${win}`);
    const r = { name, class: info.class, states: {}, clicks: {} };
    const shot = async (o, tag) => h(`shot ${join(outDir, `caption-${name.replace(/\W+/g, "-")}-${tag}.png`)} ${o.x - 220} ${o.y - 4} ${o.w + 240} ${o.h + 12}`).catch(() => {});

    // 1. Visual, active then inactive.
    for (const state of ["active", "inactive"]) {
      await h(`front ${state === "active" ? win : anchor}`);
      const t0 = Date.now();
      let seenAt = null;
      let worst = 0;
      let bad = 0;
      let samples = 0;
      while (Date.now() - t0 < APPEAR_MS + SAMPLE_MS) {
        const o = await overlayOf(win);
        samples++;
        if (o) {
          if (seenAt === null) seenAt = Date.now() - t0;
          worst = Math.max(worst, o.worst);
          if (o.badRows > 0 && bad++ === 0) {
            fail(`${name} (${state}): ${o.badRows} of ${o.rows} overlay rows differ from the title bar by up to ${o.worst}`);
            await shot(o, state);
          }
        }
        if (seenAt !== null && Date.now() - t0 - seenAt >= SAMPLE_MS) break;
        await sleep(120);
      }
      r.states[state] = { overlay: seenAt !== null, appearedMs: seenAt, worst, samples };
      if (seenAt === null) fail(`${name} (${state}): Lens's buttons never appeared (${info.class})`);
      console.log(`${seenAt === null ? "FAIL" : "ok  "} ${name} ${state}: ${seenAt === null ? "no buttons" : `buttons in ${seenAt} ms, worst row difference ${worst}`}`);
    }

    // 2. Function: click each dot with the real cursor.
    await h(`front ${win}`);
    const click = async (k, label, ok, ms = 2500) => {
      const o = await waitOverlay(win, 3000);
      if (!o) { r.clicks[label] = "no buttons to click"; fail(`${name}: no buttons to click for ${label}`); return false; }
      const st0 = await h(`state ${win}`);
      const p = dot(o, st0.dpi || 96, k);
      await h(`click ${p.x} ${p.y}`);
      const st = await waitState(win, ok, ms);
      r.clicks[label] = st ? "ok" : "no effect";
      if (!st) { fail(`${name}: clicking ${label} did nothing`); await shot(o, `click-${label}`); }
      return !!st;
    };
    if (await click(0, "minimise", (st) => st.iconic)) {
      await h(`restore ${win}`);
      await waitState(win, (st) => !st.iconic, 2000);
      await h(`front ${win}`);
      await sleep(400);
    }
    if (await click(1, "maximise", (st) => st.zoomed)) {
      await sleep(600);
      await click(1, "restore", (st) => !st.zoomed);
      await sleep(400);
    }
    await click(2, "close", (st) => !st.exists || !st.visible, 5000);
    console.log(`     ${name} clicks: ${Object.entries(r.clicks).map(([k, v]) => `${k} ${v}`).join(", ")}`);
    results.push(r);

    try { execFileSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" }); } catch {}
    if (image) { try { execFileSync("taskkill", ["/IM", image, "/T", "/F"], { stdio: "ignore" }); } catch {} }
    if (name === "Console") { try { execFileSync("taskkill", ["/FI", "WINDOWTITLE eq Lens caption test*", "/T", "/F"], { stdio: "ignore" }); } catch {} }
    await sleep(600);
  }

} catch (e) {
  fail(`the run stopped: ${e.message}`);
} finally {
  try { execFileSync("taskkill", ["/IM", "notepad.exe", "/F"], { stdio: "ignore" }); } catch {}
  h.close();
  if (s) await quit(s);
}

writeFileSync(join(outDir, "caption-report.json"), JSON.stringify({ results, failures }, null, 2));
const ran = results.filter((r) => !r.skipped);
const shown = ran.filter((r) => r.states?.active?.overlay && r.states?.inactive?.overlay).length;
const clicked = ran.filter((r) => Object.values(r.clicks || {}).every((v) => v === "ok") && Object.keys(r.clicks || {}).length === 4).length;
console.log(`[e2e:caption] ${ran.length} apps (${results.length - ran.length} not installed): buttons on ${shown}, every click worked on ${clicked}; ${failures.length} failure(s)`);
process.exit(failures.length ? 1 : 0);
