// Window buttons on real windows (docs/WINDOW_STYLING.md, "Lens sets the colour, then paints").
//
// Starts the E2E build of Lens with window buttons on, opens real apps on the Windows runner and
// samples every Lens window-button overlay on screen, active and inactive:
//   1. Browsers and other apps that draw their own title bar (Chrome, Edge, Firefox) never get an
//      overlay (with "Also on apps with their own title bar" off, the default).
//   2. Every overlay that is on screen matches the real title bar beside it on every row: its
//      background differs from the title bar by at most 2 per channel (no strip, no lines, no
//      missing border).
//   3. Classic apps get their buttons (at least Notepad), so the feature is really on.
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

// [name, exe, args, appDrawn]. appDrawn: the app draws its own title bar, so no overlay may show.
const APPS = [
  ["Notepad", "notepad.exe", [], false],
  ["Registry Editor", "regedit.exe", [], false],
  ["Console", "conhost.exe", ["cmd.exe", "/k", "title Lens caption test"], false],
  ["System Information", "msinfo32.exe", [], false],
  ["Chrome", first(join(pf, "Google/Chrome/Application/chrome.exe"), join(pf86, "Google/Chrome/Application/chrome.exe")), () => ["--no-first-run", "--no-default-browser-check", `--user-data-dir=${profile()}`, "--new-window", "about:blank"], true],
  ["Edge", first(join(pf86, "Microsoft/Edge/Application/msedge.exe"), join(pf, "Microsoft/Edge/Application/msedge.exe")), () => ["--no-first-run", "--no-default-browser-check", `--user-data-dir=${profile()}`, "--new-window", "about:blank"], true],
  ["Firefox", first(join(pf, "Mozilla Firefox/firefox.exe"), join(pf86, "Mozilla Firefox/firefox.exe")), () => ["-new-instance", "-profile", profile(), "about:blank"], true],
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
    cfg.windowControls = { ...cfg.windowControls, enabled: true, customTitleBars: false, position: "top-right" };
  });
  await sleep(1500);

  // The anchor: a Notepad in the lower half, so the app under test can lose focus to it.
  const anchorProc = spawn("notepad.exe", [], { detached: true, stdio: "ignore" });
  for (let i = 0; i < 40 && !anchor; i++) { anchor = (await h(`find ${anchorProc.pid}`)).hwnd || undefined; if (!anchor) await sleep(250); }
  if (anchor) await h(`place ${anchor} 120 470 620 220`);

  for (const [name, exe, argsOrFn, appDrawn] of APPS) {
    if (!exe) { console.log(`skip ${name}: not installed on this runner`); results.push({ name, skipped: true }); continue; }
    const args = typeof argsOrFn === "function" ? argsOrFn() : argsOrFn;
    const proc = spawn(exe, args, { detached: true, stdio: "ignore" });
    // Browsers hand off to another process: find the window by class when the pid has none.
    const cls = { Chrome: "Chrome_WidgetWin_1", Edge: "Chrome_WidgetWin_1", Firefox: "MozillaWindowClass", Console: "ConsoleWindowClass" }[name];
    let win = 0;
    for (let t0 = Date.now(); !win && Date.now() - t0 < 20000; await sleep(300)) {
      win = (await h(`find ${proc.pid}`)).hwnd || (cls ? (await h(`findclass ${cls}`)).hwnd : 0);
    }
    if (!win) { fail(`${name}: its window never appeared`); continue; }
    await h(`place ${win} 120 60 760 380`);
    await sleep(400);
    const info = await h(`info ${win}`);
    const r = { name, class: info.class, appDrawn, states: {} };

    for (const state of ["active", "inactive"]) {
      await h(`front ${state === "active" ? win : anchor}`);
      const t0 = Date.now();
      let seenAt = null;
      let worst = 0;
      let samples = 0;
      let shotDone = false;
      while (Date.now() - t0 < SAMPLE_MS + (appDrawn ? 0 : APPEAR_MS)) {
        const { overlays } = await h("scan");
        const mine = overlays.filter((o) => o.target === win);
        samples++;
        for (const o of mine) {
          if (seenAt === null) seenAt = Date.now() - t0;
          worst = Math.max(worst, o.worst);
          if (appDrawn) {
            fail(`${name} (${state}): Lens laid buttons over a title bar the app draws itself (${info.class})`);
          } else if (o.badRows > 0) {
            fail(`${name} (${state}): ${o.badRows} of ${o.rows} overlay rows differ from the title bar by up to ${o.worst}`);
          }
          if ((appDrawn || o.badRows > 0) && !shotDone) {
            shotDone = true;
            await h(`shot ${join(outDir, `caption-${name.replace(/\W+/g, "-")}-${state}.png`)} ${o.x - 220} ${o.y - 4} ${o.w + 240} ${o.h + 12}`);
          }
        }
        if (appDrawn || seenAt === null || Date.now() - t0 - seenAt < SAMPLE_MS) {
          await sleep(120);
          continue;
        }
        break;
      }
      r.states[state] = { overlay: seenAt !== null, appearedMs: seenAt, worst, samples };
      console.log(`${seenAt === null ? "    " : "ok  "} ${name} ${state}: ${appDrawn ? (seenAt === null ? "Windows' own buttons, as it must" : "OVERLAID") : seenAt === null ? "no overlay (Windows' own buttons)" : `buttons in ${seenAt} ms, worst row difference ${worst}`}`);
    }
    results.push(r);
    try { execFileSync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], { stdio: "ignore" }); } catch {}
    if (appDrawn) {
      const image = { Chrome: "chrome.exe", Edge: "msedge.exe", Firefox: "firefox.exe" }[name];
      try { execFileSync("taskkill", ["/IM", image, "/T", "/F"], { stdio: "ignore" }); } catch {}
    }
    if (name === "Console") { try { execFileSync("taskkill", ["/FI", "WINDOWTITLE eq Lens caption test*", "/T", "/F"], { stdio: "ignore" }); } catch {} }
    await sleep(500);
  }

  const notepad = results.find((r) => r.name === "Notepad");
  if (!notepad?.states?.active?.overlay) fail("Notepad never got Lens's buttons: the window-button engine is off or broken");
} catch (e) {
  fail(`the run stopped: ${e.message}`);
} finally {
  try { execFileSync("taskkill", ["/IM", "notepad.exe", "/F"], { stdio: "ignore" }); } catch {}
  h.close();
  if (s) await quit(s);
}

writeFileSync(join(outDir, "caption-report.json"), JSON.stringify({ results, failures }, null, 2));
const shown = results.filter((r) => !r.skipped && !r.appDrawn && r.states?.active?.overlay).length;
const classic = results.filter((r) => !r.skipped && !r.appDrawn).length;
const drawn = results.filter((r) => !r.skipped && r.appDrawn).length;
console.log(`[e2e:caption] ${classic} classic apps (${shown} with Lens's buttons), ${drawn} apps that draw their own title bar, active and inactive; ${failures.length} failure(s)`);
process.exit(failures.length ? 1 : 0);
