// Start-up and update switch on a real Windows desktop (DESIGN.md §9.4). Fails on anything the
// person would see as messy:
//   * a cold start: before Lens takes over, only the loading bar ("Lens") may be visible; after,
//     only the Dock, Top Bar and desktop tab; other apps' windows must not move or hang;
//   * an update switch (restart_lens_cmd, the same path as Restart to update): the desktop is
//     never without a Dock, the new Lens replaces the old one within the time limit, no other Lens
//     window opens or closes on the way (no loading bar either: the old Lens stays up), and other
//     apps' windows neither move nor hang;
//   * input: after start-up, and after a snip is escaped with a real Esc key, no Lens window may
//     catch clicks in the middle of the screen.
//
//   node tests/e2e/switch.mjs     (E2E debug build; needs Playwright and Notepad)
import { spawn, execFileSync } from "node:child_process";
import { readFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { startLens, page, invoke, sleep, lensCount } from "./lens.mjs";

const root = resolve(import.meta.dirname, "../..");
const OUT = join(root, "tests/e2e/out");
const PROBE = join(root, "tests/e2e/winprobe.ps1");
mkdirSync(OUT, { recursive: true });

const ps = (...args) => execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", PROBE, ...args.map(String)], { encoding: "utf8" });
function sampler(seconds, file, pids) {
  return spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", PROBE, "sample", String(seconds), file, pids.join(",")], { stdio: "ignore" });
}
const done = (p) => new Promise((r) => (p.exitCode !== null ? r() : p.on("exit", r)));
function samples(file) {
  return readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean).map((l) => {
    const s = JSON.parse(l);
    const arr = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
    return { t: s.t, lensPids: arr(s.lensPids), lens: arr(s.lens), wins: arr(s.wins) };
  });
}
// Probe entries are "pid|L,T,R,B|title".
const titleOf = (entry) => entry.split("|").slice(2).join("|");
const rectOf = (entry) => entry.split("|")[1];
// Untitled helper windows (WebView2's, the tray's) have no size on screen; only named ones count.
const named = (entries) => entries.map(titleOf).filter((t) => t.trim() !== "");
const pidOf = (entry) => Number(entry.slice(0, entry.indexOf("|")));
// Where and when unexpected windows were on screen, so a failure says which window it was.
function describe(list, isUnexpected, from) {
  const seen = new Map();
  for (const x of list) for (const e of x.lens) {
    if (!titleOf(e).trim() || !isUnexpected(titleOf(e))) continue;
    const k = `${pidOf(e)}|${titleOf(e)}`;
    const v = seen.get(k) || { first: x.t, last: x.t, rects: new Set() };
    v.last = x.t; v.rects.add(rectOf(e)); seen.set(k, v);
  }
  return [...seen].map(([k, v]) => `"${k.split("|").slice(1).join("|")}" (pid ${k.split("|")[0]}, at ${[...v.rects].slice(0, 3).join(" / ")}, seen ${((v.first - from) / 1000).toFixed(1)} s to ${((v.last - from) / 1000).toFixed(1)} s)`).join("; ");
}
const SURFACES = new Set(["Lens Dock", "Lens Top Bar", "Lens Desktop Folder"]);

const failures = [];
const fail = (m) => { failures.push(m); console.log(`FAIL ${m}`); };
const pass = (m) => console.log(`PASS ${m}`);

function checkWindowsStayed(list, label) {
  const first = new Map();
  let moved = 0, hung = 0;
  for (const s of list) {
    for (const w of s.wins) {
      if (!first.has(w.pid)) first.set(w.pid, w.rect);
      else if (first.get(w.pid) !== w.rect) { if (moved++ < 3) fail(`${label}: Notepad ${w.pid} moved from ${first.get(w.pid)} to ${w.rect}`); }
      if (w.hung && hung++ < 3) fail(`${label}: Notepad ${w.pid} stopped responding`);
    }
  }
  if (!moved && !hung) pass(`${label}: other apps' windows stayed put and responsive (${list.length} samples)`);
}

// A returning user: setup already done (a fresh runner profile would open first-run setup, which is
// full-screen on purpose and checked by failsafe.mjs).
{
  const { existsSync, writeFileSync } = await import("node:fs");
  const cfgPath = join(process.env.APPDATA || "", "LensUI", "config.json");
  const version = JSON.parse(readFileSync(join(root, "src-tauri/tauri.conf.json"), "utf8")).version;
  if (existsSync(cfgPath)) {
    const cfg = JSON.parse(readFileSync(cfgPath, "utf8"));
    cfg.onboardingCompleted = true;
    cfg.setupSeenVersion = version;
    // Set not to hide the Windows taskbar (hiding it grows maximised windows on purpose).
    cfg.func = { ...(cfg.func || {}), hideNativeTaskbar: false };
    writeFileSync(cfgPath, JSON.stringify(cfg, null, 2));
  }
}
// A known start: the Windows taskbar shown, as on a normal PC (earlier steps can leave it hidden).
// Lens, set not to hide it, must then leave it, and the work area, alone.
execFileSync("cmd.exe", ["/d", "/c", join(root, "Restore-Windows-Taskbar.bat")], { stdio: "ignore" });
await sleep(1000);
// Two ordinary app windows: one placed, one maximised. Neither may move.
const pads = [spawn("notepad.exe", [], { detached: true, stdio: "ignore" }), spawn("notepad.exe", [], { detached: true, stdio: "ignore" })];
await sleep(2500);
ps("place", pads[0].pid, 220, 180, 640, 420);
ps("maximize", pads[1].pid);
await sleep(800);
const padPids = pads.map((p) => p.pid);

let s;
try {
  // 1. Cold start.
  const startFile = join(OUT, "switch-start.jsonl");
  const probe1 = sampler(40, startFile, padPids);
  await sleep(1500);
  s = await startLens();
  const t0 = Date.now();
  while (!s.logs.join("").includes("Lens takes over the desktop") && Date.now() - t0 < 60000) await sleep(200);
  const revealAt = Date.now();
  if (Date.now() - t0 >= 60000) fail("cold start: Lens never took over the desktop");
  await sleep(6000);
  probe1.kill();
  await done(probe1);
  const st = samples(startFile);
  const before = st.filter((x) => x.t < revealAt - 300);
  const after = st.filter((x) => x.t > revealAt + 1500);
  const early = new Set(before.flatMap((x) => named(x.lens)).filter((t) => t !== "Lens"));
  if (early.size) fail(`cold start: shown before Lens took over: ${[...early].join(", ")}`);
  else pass("cold start: only the loading bar before the switch");
  // First-run setup is expected on a fresh profile, after the switch.
  const extra = new Set(after.flatMap((x) => named(x.lens)).filter((t) => !SURFACES.has(t) && t !== "Lens setup"));
  if (extra.size) fail(`cold start: other Lens windows on screen after the switch: ${describe(after, (t) => !SURFACES.has(t) && t !== "Lens setup", revealAt)}`);
  else pass("cold start: only the Dock, Top Bar and desktop tab after the switch");
  checkWindowsStayed(st, "cold start");

  // 1b. Nothing of Lens may catch clicks in the middle of the screen (an invisible top-most window
  // over the desktop: Campton's PC, 2026-12-01), after start-up and after a snip is escaped.
  const lensPidsNow = () => new Set(samples(startFile).flatMap((x) => x.lensPids));
  const hitIsLens = () => { const h = ps("hit").trim(); return { h, lens: lensPidsNow().has(pidOf(h)) || /^Lens/.test(titleOf(h)) }; };
  let hit = hitIsLens();
  if (hit.lens) fail(`after start-up: a Lens window ("${titleOf(hit.h)}") catches clicks in the middle of the screen`);
  else pass("after start-up: clicks in the middle of the screen reach other apps");
  const dockForSnip = await page(s, "dock");
  await invoke(dockForSnip, "snip_start", { mode: "region", delay: 0 }).catch((e) => fail(`snip: snip_start refused (${e.message})`));
  await sleep(2500);
  const snipHit = hitIsLens();
  if (!/Snip/.test(titleOf(snipHit.h))) console.log(`note: before Esc the middle of the screen was "${titleOf(snipHit.h)}", not the snip overlay`);
  ps("esc");
  await sleep(1500);
  hit = hitIsLens();
  if (hit.lens) {
    fail(`snip: after Esc a Lens window ("${titleOf(hit.h)}") still catches clicks in the middle of the screen`);
    console.log(s.logs.join("").split(/\r?\n/).filter((l) => /Snip|snip/.test(l)).slice(-15).join("\n"));
  }
  else pass("snip: Esc takes the overlay away and clicks reach other apps again");

  // 2. Update switch, same path as Restart to update.
  const dock = await page(s, "dock");
  const oldPids = new Set(after.flatMap((x) => x.lensPids));
  const switchFile = join(OUT, "switch-update.jsonl");
  const probe2 = sampler(70, switchFile, padPids);
  await sleep(1500);
  const asked = Date.now();
  await invoke(dock, "restart_lens_cmd").catch((e) => fail(`update switch: restart_lens_cmd refused (${e.message})`));
  await s.browser.close().catch(() => {});
  await done(probe2);
  const sw = samples(switchFile);
  const during = sw.filter((x) => x.t >= asked);
  const empty = during.filter((x) => !x.lens.some((e) => titleOf(e) === "Lens Dock"));
  if (empty.length) fail(`update switch: no Dock on screen for ${empty.length} samples (~${empty.length * 100} ms)`);
  else pass("update switch: a Dock was on screen the whole time");
  const replaced = during.find((x) => x.lens.some((e) => titleOf(e) === "Lens Dock" && !oldPids.has(pidOf(e))) && !x.lensPids.some((p) => oldPids.has(p)));
  if (!replaced) fail("update switch: the new Lens did not replace the old one within 70 s");
  else pass(`update switch: new Lens took over in ${((replaced.t - asked) / 1000).toFixed(1)} s`);
  const popped = new Set(during.flatMap((x) => named(x.lens)).filter((t) => !SURFACES.has(t)));
  if (popped.size) {
    fail(`update switch: windows opened on the way: ${describe(during, (t) => !SURFACES.has(t), asked)}`);
    // Say what a notification pop-up was showing (Lens keeps its history in notifications.json).
    if (popped.has("Lens Notifications")) {
      try {
        const hist = JSON.parse(readFileSync(join(process.env.APPDATA || "", "LensUI", "notifications.json"), "utf8"));
        const items = Array.isArray(hist) ? hist : hist.items || [];
        console.log(`note: last notifications: ${JSON.stringify(items.slice(-3))}`);
      } catch (e) {
        console.log(`note: no notification history to show (${e.message})`);
      }
    }
  }
  else pass("update switch: nothing else opened or closed on screen");
  checkWindowsStayed(sw, "update switch");
} finally {
  try { execFileSync("taskkill", ["/F", "/IM", "lens-ui.exe"], { stdio: "ignore" }); } catch {}
  for (const p of pads) { try { process.kill(p.pid); } catch {} }
  for (let i = 0; i < 20 && lensCount() > 0; i++) await sleep(250);
}
console.log(failures.length ? `\n${failures.length} problem(s) in the start-up and update switch.` : "\nStart-up and update switch were clean.");
process.exit(failures.length ? 1 : 0);
