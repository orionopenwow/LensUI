// Failsafe chaos on real Windows (docs/FAILSAFE.md §8). Real app, driven over CDP like run.mjs.
// Each scenario breaks something on purpose and checks that the desktop stays usable:
//
//   config-damaged   config.json with wrong-typed values: only those fall back to defaults, a
//                    copy of the old file is kept, the rest of the settings survive.
//   config-garbage   config.json that is not JSON at all: Lens starts with defaults, keeps a copy.
//   kill-switch      features.json switches a feature off for the run; saving settings does not
//                    rewrite the stored choice.
//   crash-loop       Lens is killed twice before its UI is up; the third start is offered Safe
//                    Mode (answered through LENS_SAFE_MODE_CHOICE): optional features and every
//                    low-level hook stay off, and the stored settings are untouched.
//   crash-loop-quit  the same, answered "quit": Lens exits at once and changes nothing.
//   surface-crash    a window is made to throw while rendering: it reports, reloads itself and
//                    the rest of Lens carries on.
//   webview-killed   every WebView2 renderer of Lens is killed: the Lens process survives, and
//                    the Dock page is reloaded within seconds (WebView2 reports the dead renderer).
//   registry-denied  the HKCU Run key is made read-only, then "start with Windows" is switched
//                    on: the command reports the failure, Lens keeps running.
//   first-run-windows  a first start with the real first-run windows (setup, then the Lens
//                    Browser welcome after setup's hand-off): settings saves keep Lens up.
//   guardian-killed  Lens hides the taskbar and makes Notepad see-through, then is killed with
//                    `taskkill /T /F` (End process tree): its guardian brings the taskbar back
//                    and makes Notepad opaque again within seconds, then tidies up and exits.
//   guardian-frozen  every Lens thread is frozen (a debugger attaches and never lets go): the
//                    guardian brings the taskbar back while Lens is still frozen, and puts the
//                    rest back once the frozen Lens is gone.
//   guardian-quit    a clean Quit: the guardian has nothing to do, says so and exits.
//
// Lens' own data folder is saved before the first scenario and put back after the last one.
//
// Run on Windows after the E2E build (see run.mjs):  node tests/e2e/failsafe.mjs
// Env: LENS_EXE, E2E_CDP_PORT, FAILSAFE_ONLY=<id,id>, FAILSAFE_RUN=1 (needed outside CI).
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync, spawn } from "node:child_process";
import { join, resolve } from "node:path";
import { chromium } from "playwright";

const root = resolve(import.meta.dirname, "../..");
const outDir = join(root, "tests/e2e/out");
mkdirSync(outDir, { recursive: true });
const EXE = resolve(process.env.LENS_EXE || join(root, "src-tauri/target/debug/lens-ui.exe"));
const PORT = Number(process.env.E2E_CDP_PORT || 9222);
const ONLY = (process.env.FAILSAFE_ONLY || "").split(",").filter(Boolean);
// Runs every selected scenario this many times (to measure a flaky one: FAILSAFE_REPEAT=10).
const REPEAT = Math.max(1, Number(process.env.FAILSAFE_REPEAT || 1));
const DATA = join(process.env.APPDATA || "", "LensUI");
const CONFIG = join(DATA, "config.json");
const FEATURES = join(DATA, "features.json");
const BOOT = join(DATA, "boot-guard.json");
const GUARDIAN_DIR = join(process.env.LOCALAPPDATA || "", "LensUI", "guardian");
const GUARDIAN_LOG = join(DATA, "logs", "guardian.log");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------------------------
// Driving the app
// ---------------------------------------------------------------------------------------------

function ps(command) {
  try {
    return execFileSync("powershell", ["-NoProfile", "-Command", command], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

const lensProcessCount = () => Number(ps("(Get-Process lens-ui -ErrorAction SilentlyContinue | Measure-Object).Count")) || 0;

function killLens() {
  try {
    execFileSync("taskkill", ["/IM", "lens-ui.exe", "/T", "/F"], { stdio: "ignore" });
  } catch {}
}

function spawnLens(env = {}, args = []) {
  const logs = [];
  const proc = spawn(EXE, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: false, env: { ...process.env, ...env } });
  proc.stdout.on("data", (b) => logs.push(String(b)));
  proc.stderr.on("data", (b) => logs.push(String(b)));
  return { proc, logs };
}

/** The Lens started last, so a failed scenario can say how it ended and what it printed. */
let lastStart = null;

async function startLens(env = {}, timeoutMs = 60000, args = []) {
  const { proc, logs } = spawnLens(env, args);
  lastStart = { proc, logs };
  const t0 = Date.now();
  let up = false;
  while (Date.now() - t0 < timeoutMs) {
    if (proc.exitCode !== null) throw new Error(`lens-ui exited with ${proc.exitCode} before its webviews came up:\n${logs.join("").slice(-2000)}`);
    try {
      if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) {
        up = true;
        break;
      }
    } catch {}
    await sleep(500);
  }
  if (!up) throw new Error(`no DevTools port after ${timeoutMs} ms:\n${logs.join("").slice(-2000)}`);
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`, { timeout: 30000 });
  return { proc, browser, logs };
}

function surfaces(s) {
  const map = {};
  for (const p of s.browser.contexts().flatMap((c) => c.pages())) {
    try {
      const surface = new URL(p.url()).searchParams.get("surface");
      if (surface && !p.isClosed()) map[surface] = p;
    } catch {}
  }
  return map;
}

/** Polls `check` (sync or async) every 250 ms until it is truthy or `ms` passes. */
async function waitFor(check, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try {
      if (await check()) return true;
    } catch {}
    await sleep(250);
  }
  return false;
}

async function waitForSurface(s, name, ms = 40000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const p = surfaces(s)[name];
    if (p) {
      try {
        await p.waitForFunction(() => !!window.__TAURI_INTERNALS__ && (document.getElementById("root")?.innerHTML.length || 0) > 0, null, { timeout: 5000 });
        return p;
      } catch {}
    }
    await sleep(400);
  }
  throw new Error(`no "${name}" window after ${ms} ms (have: ${Object.keys(surfaces(s)).join(", ")})`);
}

async function invoke(page, cmd, args = {}) {
  const r = await page.evaluate(
    ([cmd, args]) => window.__TAURI_INTERNALS__.invoke(cmd, args).then((v) => ({ ok: true, v }), (e) => ({ ok: false, e: String(e) })),
    [cmd, args]
  );
  if (!r.ok) throw new Error(`${cmd} failed: ${r.e}`);
  return r.v;
}

async function quitLens(s) {
  const m = surfaces(s);
  const p = m.dock || Object.values(m)[0];
  if (p) await p.evaluate(() => { window.__TAURI_INTERNALS__.invoke("quit_lens").catch(() => {}); }).catch(() => {});
  for (let i = 0; i < 40 && lensProcessCount() > 0; i++) await sleep(500);
  await s.browser.close().catch(() => {});
  if (lensProcessCount() > 0) killLens();
}

/** Evaluates `expression` in the page of one surface through its own DevTools socket.
 *  Returns the value, or undefined if the page is not there or does not answer in time. */
async function cdpEval(surface, expression, timeoutMs = 6000) {
  try {
    const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const target = targets.find((t) => t.type === "page" && t.webSocketDebuggerUrl && String(t.url).includes(`surface=${surface}`));
    if (!target) return undefined;
    return await new Promise((done) => {
      const ws = new WebSocket(target.webSocketDebuggerUrl);
      const finish = (v) => {
        clearTimeout(timer);
        try { ws.close(); } catch {}
        done(v);
      };
      const timer = setTimeout(() => finish(undefined), timeoutMs);
      ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }));
      ws.onmessage = (m) => {
        const msg = JSON.parse(String(m.data));
        if (msg.id === 1) finish(msg.result?.result?.value);
      };
      ws.onerror = () => finish(undefined);
    });
  } catch {
    return undefined;
  }
}

/** The DevTools targets that show the Settings page. */
async function settingsTargets() {
  try {
    const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    return targets.filter((t) => t.type === "page" && t.webSocketDebuggerUrl && String(t.url).includes("surface=settings"));
  } catch {
    return [];
  }
}

/** Like cdpEval, but for one fixed target (its id survives a reload of the page). */
async function cdpEvalTarget(target, expression, timeoutMs = 6000) {
  return new Promise((done) => {
    let ws;
    const finish = (v) => {
      clearTimeout(timer);
      try { ws?.close(); } catch {}
      done(v);
    };
    const timer = setTimeout(() => finish(undefined), timeoutMs);
    try {
      ws = new WebSocket(target.webSocketDebuggerUrl);
    } catch {
      finish(undefined);
      return;
    }
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }));
    ws.onmessage = (m) => {
      const msg = JSON.parse(String(m.data));
      if (msg.id === 1) finish(msg.result?.result?.value);
    };
    ws.onerror = () => finish(undefined);
  });
}

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const unreadableCopies = () => (existsSync(DATA) ? readdirSync(DATA).filter((f) => f.startsWith("config.json.unreadable-")) : []);
function expect(problems, ok, what) {
  if (!ok) problems.push(what);
}

/** Starts Lens once with a good config and quits it cleanly, so every scenario begins from a
 *  config Lens wrote itself and a boot record with no unfinished starts. */
async function cleanStart() {
  rmSync(BOOT, { force: true });
  rmSync(FEATURES, { force: true });
  const s = await startLens({ LENS_SAFE_MODE_CHOICE: "normal" });
  await waitForSurface(s, "dock");
  await quitLens(s);
}

// ---------------------------------------------------------------------------------------------
// The guardian (src-tauri/src/guardian, docs/FAILSAFE.md §11)
// ---------------------------------------------------------------------------------------------

const WIN32 = `Add-Type -Namespace LensE2E -Name W -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr FindWindow(string c, string t); [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h); [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int i); [DllImport("kernel32.dll")] public static extern bool DebugActiveProcess(int pid);'`;
const taskbarVisible = () => ps(`${WIN32}; [LensE2E.W]::IsWindowVisible([LensE2E.W]::FindWindow('Shell_TrayWnd', $null))`) === "True";
const isLayered = (hwnd) => ps(`${WIN32}; ([LensE2E.W]::GetWindowLong([IntPtr]${hwnd}, -20) -band 0x80000) -ne 0`) === "True";
const guardianCount = () => Number(ps("(Get-Process | Where-Object { $_.ProcessName -like 'lens-guardian-*' } | Measure-Object).Count")) || 0;
const guardianLog = () => (existsSync(GUARDIAN_LOG) ? readFileSync(GUARDIAN_LOG, "utf8") : "");
const journalOf = (pid) => join(GUARDIAN_DIR, `lens-${pid}.json`);

/** Lens with the taskbar hidden and other apps' windows made see-through (glass opacity 60 %).
 *  The settings before are kept and put back by `restoreConfig` once the scenario is over. */
let configBefore = null;
function configForGuardian() {
  configBefore = readFileSync(CONFIG, "utf8");
  const cfg = JSON.parse(configBefore);
  cfg.func.hideNativeTaskbar = true;
  cfg.theme.glassOpacity = 0.6;
  writeFileSync(CONFIG, JSON.stringify(cfg));
}
function restoreConfig() {
  if (configBefore !== null) writeFileSync(CONFIG, configBefore);
  configBefore = null;
}

/** Starts Lens (and Notepad, a window for it to style) and waits until the taskbar is hidden,
 *  the guardian runs and the journal says so. Returns { s, notepad } (notepad: hwnd or ""). */
async function startGuarded(problems) {
  configForGuardian();
  spawn("notepad.exe", [], { stdio: "ignore", detached: true }).unref();
  const s = await startLens({ LENS_SAFE_MODE_CHOICE: "normal" });
  await waitForSurface(s, "dock");
  expect(problems, await waitFor(() => !taskbarVisible(), 20000), "Lens did not hide the taskbar (this scenario needs it hidden)");
  expect(problems, await waitFor(() => guardianCount() > 0, 20000), "no lens-guardian process is running next to Lens");
  const journal = journalOf(s.proc.pid);
  expect(problems, await waitFor(() => existsSync(journal) && readJson(journal).taskbarHidden === true, 10000), "the guardian's journal does not say the taskbar is hidden");
  const notepad = ps("(Get-Process notepad -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1).MainWindowHandle");
  const styled = !!notepad && (await waitFor(() => isLayered(notepad), 20000));
  if (!styled) console.log("      (Lens did not make Notepad see-through on this runner; the window part is not checked)");
  return { s, notepad: styled ? notepad : "" };
}

/** After Lens is gone: everything back, the journal tidied away, the guardian gone. */
async function expectGivenBack(problems, pid, notepad, t0) {
  const back = await waitFor(() => taskbarVisible(), 10000);
  expect(problems, back, "the taskbar did not come back within 10 s of Lens ending");
  if (back) console.log(`      taskbar back ${Date.now() - t0} ms after Lens ended`);
  if (notepad) expect(problems, await waitFor(() => !isLayered(notepad), 10000), "Notepad stayed see-through after Lens ended");
  expect(problems, await waitFor(() => !existsSync(journalOf(pid)), 10000), "the guardian did not tidy away the journal");
  expect(problems, await waitFor(() => guardianCount() === 0, 10000), "the guardian is still running after it put things back");
  expect(problems, guardianLog().includes(`Lens ${pid} ended without putting things back`), `the guardian log does not report the restore:\n${guardianLog().slice(-800)}`);
}

function closeNotepad() {
  ps("Stop-Process -Name notepad -Force -ErrorAction SilentlyContinue");
}

// ---------------------------------------------------------------------------------------------
// Scenarios
// ---------------------------------------------------------------------------------------------

const WINLOGON = "HKCU:\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Winlogon";
const shellOverride = () => ps(`(Get-ItemProperty -Path '${WINLOGON}' -Name Shell -ErrorAction SilentlyContinue).Shell`);

const SCENARIOS = [
  {
    id: "signin-gate",
    title: "a sign-in start (--autostart) waits for the desktop, then starts normally",
    async run(problems) {
      const t0 = Date.now();
      const s = await startLens({ LENS_SAFE_MODE_CHOICE: "normal", LENS_E2E_ALLOW_AUTOSTART: "1" }, 150000, ["--autostart"]);
      try {
        await waitForSurface(s, "dock");
        const said = s.logs.join("");
        expect(problems, /Sign-in: the desktop is ready after \d+ ms/.test(said), `the sign-in gate did not report the desktop ready:\n${said.slice(-800)}`);
        const waited = Number((said.match(/ready after (\d+) ms/) || [])[1] || 0);
        expect(problems, waited >= 2900, `windows came up before the desktop had been ready for 3 s (${waited} ms)`);
        console.log(`  signin-gate: desktop ready after ${waited} ms, dock up after ${Date.now() - t0} ms`);
      } finally {
        await quitLens(s);
      }
    },
  },
  {
    id: "shell-override-healed",
    title: "a Shell Mode override left behind without Tester mode is removed at start-up",
    async run(problems) {
      const before = shellOverride();
      ps(`Set-ItemProperty -Path '${WINLOGON}' -Name Shell -Value '"${EXE}" --shell'`);
      expect(problems, /--shell/.test(shellOverride()), "could not plant the test override (registry not writable?)");
      const s = await startLens({ LENS_SAFE_MODE_CHOICE: "normal" });
      try {
        await waitForSurface(s, "dock");
        const now = shellOverride();
        expect(problems, !/lens-ui|--shell/i.test(now), `the Shell Mode override is still there: "${now}"`);
        const status = await invoke(surfaces(s).dock, "get_shell_mode_status_cmd");
        expect(problems, status.enabled === false, "Shell Mode still reports enabled");
        let refused = "";
        try {
          await invoke(surfaces(s).dock, "enable_shell_mode_cmd");
        } catch (e) {
          refused = String(e);
        }
        expect(problems, /Tester mode/.test(refused), `enabling Shell Mode without Tester mode was not refused (${refused || "it was allowed"})`);
      } finally {
        await quitLens(s);
        if (/lens-ui|--shell/i.test(shellOverride())) ps(`Remove-ItemProperty -Path '${WINLOGON}' -Name Shell -ErrorAction SilentlyContinue`);
        if (before && !/lens-ui|--shell/i.test(before)) ps(`Set-ItemProperty -Path '${WINLOGON}' -Name Shell -Value '${before}'`);
      }
    },
  },
  {
    id: "config-damaged",
    title: "wrong-typed values in config.json fall back alone; the rest survives",
    async run(problems) {
      const cfg = readJson(CONFIG);
      const copiesBefore = unreadableCopies().length;
      cfg.theme.customAccent = "#12ab34";
      cfg.theme.borderRadius = "very round";
      cfg.dock = "this used to be an object";
      writeFileSync(CONFIG, JSON.stringify(cfg));
      const s = await startLens({ LENS_SAFE_MODE_CHOICE: "normal" });
      try {
        const dock = await waitForSurface(s, "dock");
        const live = await invoke(dock, "get_config");
        expect(problems, live.dock && typeof live.dock === "object", "the dock section did not fall back to its defaults");
        expect(problems, typeof live.theme.borderRadius === "number", "theme.borderRadius did not fall back to its default");
        expect(problems, live.theme.customAccent === "#12ab34", "an undamaged value in the same section was lost");
        const report = await invoke(dock, "failsafe_status");
        const repairs = report.status.configRepairs;
        expect(problems, repairs.includes("dock"), `the repair list does not name "dock" (${repairs.join(", ")})`);
        expect(problems, repairs.includes("theme.borderRadius"), `the repair list does not name "theme.borderRadius" (${repairs.join(", ")})`);
        expect(problems, unreadableCopies().length === copiesBefore + 1, "no copy of the damaged file was kept");
        expect(problems, typeof readJson(CONFIG).dock === "object", "config.json on disk was not rewritten in a loadable form");
      } finally {
        await quitLens(s);
      }
    },
  },
  {
    id: "config-garbage",
    title: "a config.json that is not JSON starts Lens with defaults and keeps a copy",
    async run(problems) {
      const copiesBefore = unreadableCopies().length;
      writeFileSync(CONFIG, '{{{ "theme": not json at all \u0000\u0001');
      const s = await startLens({ LENS_SAFE_MODE_CHOICE: "normal" });
      try {
        const dock = await waitForSurface(s, "dock");
        const live = await invoke(dock, "get_config");
        expect(problems, !!live.theme && !!live.dock && !!live.func, "Lens did not start with a full default config");
        const report = await invoke(dock, "failsafe_status");
        expect(problems, report.status.configRepairs.length > 0, "the Safety net does not say the settings were reset");
        expect(problems, unreadableCopies().length === copiesBefore + 1, "no copy of the unreadable file was kept");
      } finally {
        await quitLens(s);
      }
    },
  },
  {
    id: "kill-switch",
    title: "features.json holds a feature off without rewriting the stored choice",
    async run(problems) {
      const cfg = readJson(CONFIG);
      cfg.hotCorners.enabled = true;
      writeFileSync(CONFIG, JSON.stringify(cfg));
      writeFileSync(FEATURES, JSON.stringify({ off: ["hotCorners", "no-such-feature"] }));
      const s = await startLens({ LENS_SAFE_MODE_CHOICE: "normal" });
      try {
        const dock = await waitForSurface(s, "dock");
        const live = await invoke(dock, "get_config");
        expect(problems, live.hotCorners.enabled === false, "the switched-off feature is on in the running config");
        const report = await invoke(dock, "failsafe_status");
        expect(problems, report.status.killed.includes("hotCorners"), "the Safety net does not list the kill switch");
        expect(problems, !report.status.killed.includes("no-such-feature"), "an unknown feature id was accepted");
        expect(problems, report.switches.some((x) => x.id === "hotCorners" && x.off), "the switch list does not show it as off");
        // Saving any setting must not write the held-off value over the person's choice.
        live.theme.customAccent = "#0a0b0c";
        await invoke(dock, "save_config_cmd", { newConfig: live });
        await sleep(800);
        const stored = readJson(CONFIG);
        expect(problems, stored.hotCorners.enabled === true, "saving settings rewrote the stored choice of a held-off feature");
        expect(problems, stored.theme.customAccent === "#0a0b0c", "the unrelated setting was not saved");
      } finally {
        await quitLens(s);
        rmSync(FEATURES, { force: true });
      }
    },
  },
  {
    id: "crash-loop",
    title: "two starts killed before the UI is up lead to Safe Mode, hooks off, settings untouched",
    async run(problems) {
      const cfg = readJson(CONFIG);
      cfg.altDrag.enabled = true;
      cfg.func.clipboardHistory = true;
      writeFileSync(CONFIG, JSON.stringify(cfg));
      rmSync(BOOT, { force: true });
      for (let i = 0; i < 2; i++) {
        spawnLens({ LENS_SAFE_MODE_CHOICE: "normal" });
        await sleep(3500); // well inside the 20 s after which a start counts as good
        killLens();
        for (let k = 0; k < 20 && lensProcessCount() > 0; k++) await sleep(300);
      }
      const record = existsSync(BOOT) ? readJson(BOOT) : { starts: [] };
      expect(problems, record.starts.filter((x) => !x.ok).length >= 2, `the boot record does not show two unfinished starts (${JSON.stringify(record)})`);
      const s = await startLens({ LENS_SAFE_MODE_CHOICE: "safe" });
      try {
        const dock = await waitForSurface(s, "dock");
        const report = await invoke(dock, "failsafe_status");
        expect(problems, report.status.safeMode === true, "the third start is not in Safe Mode");
        expect(problems, /did not finish starting/.test(report.status.safeReason), `unexpected Safe Mode reason: ${report.status.safeReason}`);
        const live = await invoke(dock, "get_config");
        expect(problems, live.altDrag.enabled === false && live.func.clipboardHistory === false, "optional features are on in Safe Mode");
        const input = await invoke(dock, "input_status_cmd");
        expect(problems, !input.keyboardHook && !input.mouseHook, "a low-level hook is installed in Safe Mode");
        const stored = readJson(CONFIG);
        expect(problems, stored.altDrag.enabled === true && stored.func.clipboardHistory === true, "Safe Mode rewrote the stored settings");
        // Saving in Safe Mode keeps the stored choices too.
        await invoke(dock, "save_config_cmd", { newConfig: live });
        await sleep(800);
        expect(problems, readJson(CONFIG).altDrag.enabled === true, "saving in Safe Mode switched a feature off for good");
      } finally {
        await quitLens(s);
      }
      // The next start is normal again and is not asked anything.
      const s2 = await startLens({ LENS_SAFE_MODE_CHOICE: "quit" });
      try {
        const dock = await waitForSurface(s2, "dock");
        const report = await invoke(dock, "failsafe_status");
        expect(problems, report.status.safeMode === false, "Safe Mode did not end with the restart");
        const live = await invoke(dock, "get_config");
        live.altDrag.enabled = false;
        live.func.clipboardHistory = false;
        await invoke(dock, "save_config_cmd", { newConfig: live });
      } finally {
        await quitLens(s2);
      }
    },
  },
  {
    id: "crash-loop-quit",
    title: "answering the Safe Mode question with Quit exits at once and counts as no failure",
    async run(problems) {
      rmSync(BOOT, { force: true });
      for (let i = 0; i < 2; i++) {
        spawnLens({ LENS_SAFE_MODE_CHOICE: "normal" });
        await sleep(3500);
        killLens();
        for (let k = 0; k < 20 && lensProcessCount() > 0; k++) await sleep(300);
      }
      const { proc } = spawnLens({ LENS_SAFE_MODE_CHOICE: "quit" });
      let code = null;
      for (let i = 0; i < 40 && code === null; i++) {
        await sleep(500);
        code = proc.exitCode;
      }
      expect(problems, code === 0, `Lens did not exit cleanly after "quit" (exit code ${code})`);
      // Explorer was opened on the crash reports folder; close that window again.
      ps("(New-Object -ComObject Shell.Application).Windows() | Where-Object { $_.LocationURL -like '*LensUI/crashes*' } | ForEach-Object { $_.Quit() }");
      const record = existsSync(BOOT) ? readJson(BOOT) : { starts: [] };
      expect(problems, record.starts.length > 0 && record.starts[record.starts.length - 1].ok === true, "the start that was declined is recorded as a failure");
      killLens();
      rmSync(BOOT, { force: true });
    },
  },
  {
    id: "surface-crash",
    title: "a window that throws while rendering reports, reloads itself, and Lens carries on",
    async run(problems) {
      const s = await startLens({ LENS_SAFE_MODE_CHOICE: "normal" });
      try {
        const dock = await waitForSurface(s, "dock");
        // Diagnostics for the "two Settings pages" failure: how many existed before Settings was opened.
        const before = await settingsTargets();
        const t0 = Date.now();
        await invoke(dock, "open_surface", { label: "settings" });
        let settings = await waitForSurface(s, "settings");
        await sleep(1500);
        settings = await waitForSurface(s, "settings");
        // Everything below talks to one DevTools target (the Settings window's page), fixed before
        // the crash, so a second page with the same URL can never be read by mistake (B-31: the
        // earlier versions of this check could not tell which page they were reading).
        const targets = await settingsTargets();
        if (targets.length !== 1) {
          // Show every DevTools target so the extra page can be identified from the CI log.
          const all = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json().catch(() => []);
          console.log(`  /json/list (${all.length} targets):\n${all.map((t) => `    ${t.type} | ${t.id} | ${t.title} | ${t.url}`).join("\n")}`);
          // Which window and webview each Settings page belongs to, and when it started.
          for (const t of targets) {
            const who = await cdpEvalTarget(t, "JSON.stringify({ win: window.__TAURI_INTERNALS__?.metadata?.currentWindow?.label, view: window.__TAURI_INTERNALS__?.metadata?.currentWebview?.label, vis: document.visibilityState, age: Math.round(performance.now()), root: document.getElementById('root')?.innerHTML.length || 0, nav: performance.getEntriesByType('navigation')[0]?.type })");
            console.log(`    settings target ${t.id}: ${who}`);
          }
          console.log(`    before open_surface (${Date.now() - t0} ms ago): ${before.map((t) => t.id).join(", ") || "none"}`);
          const tauriViews = await cdpEvalTarget(targets[0], "window.__TAURI_INTERNALS__.invoke('plugin:webview|get_all_webviews').then((v) => JSON.stringify(v)).catch((e) => 'error: ' + e)");
          console.log(`    Tauri webviews: ${tauriViews}`);
          const log = await invoke(dock, "tester_log_get", { after: null, limit: 80 }).catch((e) => [{ area: "e2e", message: String(e) }]);
          console.log(`    session log (last ${log.length}):\n${log.map((l) => `      ${l.level || ""} ${l.area}: ${String(l.message).slice(0, 200)}`).join("\n")}`);
        }
        expect(problems, targets.length === 1, `expected one Settings page, found ${targets.length}`);
        const target = targets[0];
        await cdpEvalTarget(target, "window.__beforeCrash = true; window.dispatchEvent(new Event('lens:test-crash')); true");
        let reloaded = false;
        for (const t0 = Date.now(); Date.now() - t0 < 8000 && !reloaded; await sleep(100)) {
          const marker = await cdpEvalTarget(target, "!!window.__beforeCrash && (document.getElementById('root') ? 1 : 0)", 1500);
          if (marker === false) reloaded = true;
        }
        expect(problems, reloaded, "the crashed window did not reload itself within 8 s");
        // The boundary records the notice when it is on screen (sessionStorage survives the reload).
        const notice = await cdpEvalTarget(target, "sessionStorage.getItem('lens.failsafe.settings.notice') || ''");
        expect(problems, /Reloading/.test(String(notice)), `the crashed window never showed "Reloading…" (recorded: ${JSON.stringify(notice)})`);
        settings = await waitForSurface(s, "settings");
        const back = await settings.evaluate(() => !document.querySelector(".fs-problem") && (document.getElementById("root")?.innerHTML.length || 0) > 0);
        expect(problems, back, "the window did not come back after its automatic reload");
        const log = await invoke(dock, "tester_log_get", { after: null, limit: 500 }).catch(() => []);
        expect(problems, log.some((l) => l.area === "ui-crash"), "the crash is not in the session log");
        // The Dock never noticed.
        expect(problems, (await invoke(dock, "get_config")).theme !== undefined, "the Dock stopped answering after another window crashed");
      } finally {
        await quitLens(s);
      }
    },
  },
  {
    id: "webview-killed",
    title: "killing every WebView2 renderer leaves Lens running and the Dock page is reloaded",
    async run(problems) {
      const s = await startLens({ LENS_SAFE_MODE_CHOICE: "normal", LENS_ALIVE_STALE_SECS: "12" });
      try {
        await waitForSurface(s, "dock");
        // Wait for the signal that the Dock's renderer is watched (app::renderer logs it), not a
        // fixed time. Without it the heartbeat probe still has to bring the Dock back.
        const watched = await waitFor(() => s.logs.join("").includes("Watching the dock page's renderer"), 20000);
        if (!watched) console.log("      WARN webview-killed: the Dock's renderer was never reported as watched (B-31 trace)");
        // Kill only once the start-up windows are built. WebView2 creates each window on the main
        // thread; a renderer killed in the middle of such a build can keep the main thread busy for
        // a long time, and then nothing can reload anything (B-31b, a separate case).
        const built = await waitFor(() => s.logs.join("").includes("Start-up windows built."), 90000);
        if (!built) console.log("      WARN webview-killed: start-up windows were still being built at the kill (B-31b)");
        await sleep(1500); // one heartbeat
        await s.browser.close().catch(() => {});
        const killed = ps(
          "$n = 0; Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe'\" | Where-Object { $_.CommandLine -match '--type=renderer' -and $_.CommandLine -match 'lens-ui' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; $n++ }; $n"
        );
        expect(problems, Number(killed) > 0, "found no Lens WebView2 renderer to kill");
        const killedAt = Date.now();
        await sleep(1000);
        expect(problems, lensProcessCount() > 0, "Lens went down with its WebView renderers");
        // Deterministic: wait for Lens to say it reloaded the Dock (either path), then for the
        // reloaded page to answer. Playwright cannot follow targets through a renderer crash, so
        // the page is asked directly over its DevTools socket (cdpEval).
        const reloadLine = /The dock page stopped answering \(([^)]*)\)/;
        const said = await waitFor(() => reloadLine.test(s.logs.join("")), 45000);
        let revived = false;
        if (said) {
          revived = await waitFor(async () => (await cdpEval("dock", "!!window.__TAURI_INTERNALS__ && (document.getElementById('root')?.innerHTML.length || 0) > 0")) === true, 30000);
        }
        if (revived) {
          const how = s.logs.join("").match(reloadLine)?.[1] ?? "?";
          console.log(`      webview-killed: Dock back ${Date.now() - killedAt} ms after the kill (${how}); watched before the kill: ${watched}`);
          for (const l of s.logs.join("").split(/\r?\n/).filter((x) => /load guard|No load guard/.test(x))) console.log(`        ${l.trim()}`);
          const hasDock = await cdpEval("dock", "window.__TAURI_INTERNALS__.invoke('get_config').then((c) => !!c && !!c.dock)");
          expect(problems, hasDock === true, "the reloaded Dock page cannot reach the backend");
          const logged = await cdpEval("dock", "window.__TAURI_INTERNALS__.invoke('tester_log_get', { after: null, limit: 500 }).then((l) => l.some((x) => x.area === 'loadguard' && /stopped answering/.test(x.message)))");
          expect(problems, logged === true, "the session log does not say the Dock page was reloaded by the load guard");
        } else {
          const lines = s.logs.join("").split(/\r?\n/).filter((l) => /\[Lens UI\]|failsafe|renderer|panick|thread/i.test(l) && !/Watching the (?!dock)/.test(l)).slice(-40);
          let targets = "";
          try {
            targets = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).map((t) => `${t.type} ${t.url}`).join("\n        ");
          } catch {}
          problems.push(`the Dock page was not reloaded after its renderer was killed (Lens ${said ? "said it reloaded it, but the page never answered" : "never said it reloaded it"}; watched before the kill: ${watched}). Lens said:\n        ${lines.join("\n        ") || "(nothing)"}\n      DevTools targets:\n        ${targets || "(none)"}`);
        }
        expect(problems, lensProcessCount() > 0, "Lens exited while recovering");
      } finally {
        await cdpEval("dock", "window.__TAURI_INTERNALS__.invoke('quit_lens').catch(() => {}); true");
        for (let i = 0; i < 30 && lensProcessCount() > 0; i++) await sleep(500);
        if (lensProcessCount() > 0) killLens();
      }
    },
  },
  {
    id: "first-run-windows",
    title: "a first start opens setup and then the browser welcome, and settings saves keep Lens up",
    async run(problems) {
      // The windows Lens opens by itself on a first start (the full-screen setup, then Lens Browser
      // on its welcome) once took the process down in this suite: a settings save ran out of main
      // thread stack while they were up (fixed in build.rs). Automated runs normally keep those
      // windows shut; LENS_E2E_FIRST_RUN_WINDOWS=1 turns the real behaviour back on.
      const cfg = readJson(CONFIG);
      cfg.onboardingCompleted = false;
      writeFileSync(CONFIG, JSON.stringify(cfg));
      const s = await startLens({ LENS_SAFE_MODE_CHOICE: "normal", LENS_E2E_FIRST_RUN_WINDOWS: "1" });
      try {
        const dock = await waitForSurface(s, "dock");
        const setup = await waitForSurface(s, "setup", 60000).catch(() => null);
        expect(problems, !!setup, `the setup window did not open on a first start (have: ${Object.keys(surfaces(s)).join(", ")})`);
        // Settings saves while the first-run windows are up (the path that overflowed before).
        const live = await invoke(dock, "get_config");
        for (let i = 0; i < 6; i++) {
          live.theme.glassOpacity = i % 2 ? 0.7 : 0.72;
          await invoke(dock, "save_config_cmd", { newConfig: live }).catch((e) => problems.push(`save ${i + 1} failed: ${e.message}`));
        }
        expect(problems, s.proc.exitCode === null, `Lens went down during settings saves with setup open (exit ${s.proc.exitCode})`);
        // Finish setup the way the setup page does: mark it done and send its hand-off.
        live.onboardingCompleted = true;
        await invoke(dock, "save_config_cmd", { newConfig: live }).catch((e) => problems.push(`finishing setup failed: ${e.message}`));
        await invoke(dock, "plugin:event|emit", { event: "lens://setup/first-run-done", payload: null }).catch((e) => problems.push(`the hand-off could not be sent: ${e.message}`));
        // The welcome opens once per PC: an earlier E2E step may already have set Lens Browser up,
        // and then Lens says so instead. Either answer proves the hand-off ran.
        const welcomed = await waitFor(() => /Lens Browser (opened for its welcome|welcome not needed)/.test(s.logs.join("")), 20000);
        expect(problems, welcomed, "setup's hand-off did not reach the browser welcome (no welcome, and no word that it wasn't needed)");
        if (/welcome not needed/.test(s.logs.join(""))) console.log("      (Lens Browser was already set up on this runner; the welcome was skipped as designed)");
        // Lens has to stay up and keep answering with the browser open beside it.
        await sleep(6000);
        expect(problems, s.proc.exitCode === null, `Lens went down after the browser welcome opened (exit ${s.proc.exitCode})`);
        expect(problems, !!(await invoke(dock, "get_config").catch(() => null)), "Lens stopped answering after the browser welcome opened");
        live.theme.glassOpacity = 0.72;
        await invoke(dock, "save_config_cmd", { newConfig: live }).catch((e) => problems.push(`a save after the welcome failed: ${e.message}`));
        expect(problems, s.proc.exitCode === null, "Lens went down on a settings save with the browser welcome open");
      } finally {
        await quitLens(s);
      }
    },
  },
  {
    id: "guardian-killed",
    title: "Lens killed outright (End process tree): its guardian brings back the taskbar and the windows it changed",
    async run(problems) {
      let s;
      try {
        const g = await startGuarded(problems);
        s = g.s;
        const pid = s.proc.pid;
        const t0 = Date.now();
        execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
        await expectGivenBack(problems, pid, g.notepad, t0);
      } finally {
        await s?.browser.close().catch(() => {});
        closeNotepad();
        if (lensProcessCount() > 0) killLens();
        restoreConfig();
      }
    },
  },
  {
    id: "guardian-frozen",
    title: "Lens frozen solid: the taskbar comes back while it is frozen, the rest once it is gone",
    async run(problems) {
      let s;
      try {
        const g = await startGuarded(problems);
        s = g.s;
        const pid = s.proc.pid;
        // A debugger that attaches and never answers stops every thread of Lens. Windows calls
        // its windows hung after 5 s; the guardian brings the taskbar back about 3 s later. When
        // this PowerShell ends, Windows ends the frozen Lens with it (kill-on-exit).
        const t0 = Date.now();
        const out = ps(`${WIN32}; if (-not [LensE2E.W]::DebugActiveProcess(${pid})) { 'attach-failed'; exit }; $t = [Diagnostics.Stopwatch]::StartNew(); while ($t.ElapsedMilliseconds -lt 16000) { if ([LensE2E.W]::IsWindowVisible([LensE2E.W]::FindWindow('Shell_TrayWnd', $null))) { "back-after-$($t.ElapsedMilliseconds)"; exit }; Start-Sleep -Milliseconds 250 }; 'still-hidden'`);
        if (out === "attach-failed") {
          console.log("      (could not freeze Lens on this runner; skipped)");
          return;
        }
        expect(problems, out.startsWith("back-after-"), `the taskbar did not come back while Lens was frozen (${out || "no answer"})`);
        if (out.startsWith("back-after-")) console.log(`      taskbar back ${out.slice(11)} ms into the freeze`);
        expect(problems, guardianLog().includes(`Lens ${pid} is not responding`), "the guardian log does not report the freeze");
        await expectGivenBack(problems, pid, g.notepad, t0);
      } finally {
        await s?.browser.close().catch(() => {});
        closeNotepad();
        if (lensProcessCount() > 0) killLens();
        restoreConfig();
      }
    },
  },
  {
    id: "guardian-quit",
    title: "a clean Quit: the guardian has nothing to put back and exits",
    async run(problems) {
      configForGuardian();
      const s = await startLens({ LENS_SAFE_MODE_CHOICE: "normal" });
      try {
        await waitForSurface(s, "dock");
      } catch (e) {
        await quitLens(s);
        restoreConfig();
        throw e;
      }
      const pid = s.proc.pid;
      expect(problems, await waitFor(() => guardianCount() > 0, 20000), "no lens-guardian process is running next to Lens");
      await quitLens(s);
      restoreConfig();
      expect(problems, await waitFor(() => taskbarVisible(), 10000), "the taskbar is not back after Quit");
      expect(problems, await waitFor(() => guardianLog().includes(`Lens ${pid} quit cleanly`), 10000), `the guardian did not see a clean quit:\n${guardianLog().slice(-800)}`);
      expect(problems, await waitFor(() => guardianCount() === 0, 10000), "the guardian is still running after Lens quit");
      expect(problems, !existsSync(journalOf(pid)), "the journal was left behind after a clean quit");
    },
  },
  {
    id: "registry-denied",
    title: "a registry key Lens may not write gives an error, not a crash",
    async run(problems) {
      const key = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
      const deny = `$acl = Get-Acl '${key}'; $rule = New-Object System.Security.AccessControl.RegistryAccessRule([System.Security.Principal.WindowsIdentity]::GetCurrent().Name, 'SetValue,CreateSubKey,Delete', 'Deny'); $acl.AddAccessRule($rule); Set-Acl '${key}' $acl; 'denied'`;
      const allow = `$acl = Get-Acl '${key}'; $acl.Access | Where-Object { $_.AccessControlType -eq 'Deny' } | ForEach-Object { [void]$acl.RemoveAccessRule($_) }; Set-Acl '${key}' $acl; 'allowed'`;
      const s = await startLens({ LENS_SAFE_MODE_CHOICE: "normal" });
      let denied = false;
      try {
        const dock = await waitForSurface(s, "dock");
        // Start from "off", so switching it on below really is a write to the Run key.
        const live = await invoke(dock, "get_config");
        live.func.runOnStartup = false;
        await invoke(dock, "save_config_cmd", { newConfig: live }).catch(() => {});
        denied = ps(deny) === "denied";
        if (!denied) {
          console.log("      (could not make the Run key read-only on this machine; skipped)");
          return;
        }
        live.func.runOnStartup = true;
        // Whatever the command answers, Lens must still be there and still answer afterwards.
        await invoke(dock, "save_config_cmd", { newConfig: live }).catch(() => {});
        await sleep(1500);
        expect(problems, lensProcessCount() > 0, "Lens went down when a registry write was refused");
        expect(problems, !!(await invoke(dock, "get_config").catch(() => null)), "Lens stopped answering after a refused registry write");
        ps(allow);
        denied = false;
        live.func.runOnStartup = false;
        await invoke(dock, "save_config_cmd", { newConfig: live }).catch(() => {});
      } finally {
        if (denied) ps(allow);
        await quitLens(s);
      }
    },
  },
];

// ---------------------------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------------------------

// A DevTools client can throw from its own internals while pages are being torn down; that must
// not end the run before Lens' data folder has been put back.
process.on("uncaughtException", (e) => console.log(`      (ignored: ${String(e && e.message ? e.message : e).slice(0, 200)})`));

if (process.platform !== "win32") {
  console.log("[failsafe] Windows only; nothing to do here.");
  process.exit(0);
}
// This test rewrites Lens' data folder (and, for one scenario, the permissions of the HKCU Run
// key) and puts both back afterwards. It is meant for the CI runner; on a PC someone uses it
// only runs when asked for by name.
if (!process.env.CI && process.env.FAILSAFE_RUN !== "1") {
  console.log("[failsafe] Not a CI runner. Set FAILSAFE_RUN=1 to run these scenarios on this PC (close Lens first).");
  process.exit(0);
}
if (!existsSync(EXE)) {
  console.error(`[failsafe] ${EXE} not found. Build first (see tests/e2e/run.mjs).`);
  process.exit(1);
}

killLens();
const backup = join(outDir, "failsafe-appdata-backup");
rmSync(backup, { recursive: true, force: true });
const hadData = existsSync(DATA);
if (hadData) cpSync(DATA, backup, { recursive: true });

const results = [];
try {
  for (const sc of SCENARIOS.flatMap((x) => Array.from({ length: REPEAT }, () => x))) {
    if (ONLY.length && !ONLY.includes(sc.id)) continue;
    const problems = [];
    const t0 = Date.now();
    try {
      await cleanStart();
      await sc.run(problems);
    } catch (e) {
      problems.push(`threw: ${String(e && e.message ? e.message : e).slice(0, 1500)}`);
    }
    if (problems.length && lastStart) {
      // How the last Lens ended and what it said last, plus any crash report it wrote.
      const exit = lastStart.proc.exitCode ?? lastStart.proc.signalCode ?? "still running";
      const tail = lastStart.logs.join("").split("\n").filter(Boolean).slice(-40);
      const crashDir = join(DATA, "crashes");
      const crashes = existsSync(crashDir) ? readdirSync(crashDir).map((f) => f + ":\n" + readFileSync(join(crashDir, f), "utf8").slice(0, 3000)) : [];
      problems.push("last Lens exit: " + exit + "\n        " + tail.join("\n        ") + (crashes.length ? "\n      crash reports:\n" + crashes.join("\n") : ""));
    }
    if (lensProcessCount() > 0) killLens();
    await sleep(800);
    const ok = problems.length === 0;
    results.push({ id: sc.id, title: sc.title, ok, seconds: (Date.now() - t0) / 1000, problems });
    console.log(`${ok ? "ok  " : "FAIL"} ${sc.id}: ${sc.title}${ok ? "" : "\n      " + problems.join("\n      ")}`);
  }
} finally {
  killLens();
  await sleep(500);
  // Put the person's (or the runner's) Lens data back exactly as it was.
  rmSync(DATA, { recursive: true, force: true });
  if (hadData) cpSync(backup, DATA, { recursive: true });
  rmSync(backup, { recursive: true, force: true });
  writeFileSync(join(outDir, "failsafe.json"), JSON.stringify(results, null, 2));
}

const failed = results.filter((r) => !r.ok);
console.log(`[failsafe] ${results.length - failed.length}/${results.length} scenarios passed`);
process.exit(failed.length ? 1 : 0);
