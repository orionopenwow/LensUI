// Lens Snip on a real Windows desktop (DESIGN.md §9, docs/SNIP.md): every promise Snip makes,
// checked with the real cursor, keyboard and clipboard, under a freeze detector.
//
// Each check runs while a second desktop helper samples every 100 ms (tools/e2e/desk.ps1
// `freeze`): Lens's Dock and Top Bar (Lens's main thread) and every snip overlay window must
// answer WM_NULL, and the sampler itself must never be starved. A check whose window takes too
// long to answer fails even if the snip worked: a frozen desktop is the bug this suite exists for
// (Campton's PC, 2026-11-30 and 2026-12-01).
//
// The truth score is the share of promises that held. Anything under 100 % fails the job.
//
// Run on Windows after the E2E build (same setup as tests/e2e/run.mjs):
//   node tests/e2e/snip.mjs                    # E2E_ONLY=rectangle,window for a subset
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { startLens, surfaces, page, invoke, quit, sleep } from "./lens.mjs";

const root = resolve(import.meta.dirname, "../..");
const outDir = join(root, "tests/e2e/out");
mkdirSync(outDir, { recursive: true });
const ONLY = (process.env.E2E_ONLY || "").split(",").filter(Boolean);

/** Budgets for the freeze detector. */
const MAIN_REPLY_MS = 1000; // Lens's main thread (Dock / Top Bar): never stuck this long
const OVERLAY_REPLY_MS = 250; // the overlay's own thread
const SAMPLER_GAP_MS = 400; // the sampler waking 100 ms apart: longer means a starved desktop
const OPEN_MS = 1500; // shortcut or click to overlay on screen

/** Log lines that mean a frozen or broken desktop. */
const BAD = [/stopped answering/, /dropped the mouse hook/, /panicked at/, /held the main thread/, /main thread has not answered/, /The load guard gave up/, /\[Lens Snip\]/];

// ---- desktop helpers: one drives, one samples ---------------------------------------------------
function helper() {
  const p = spawn("powershell", ["-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-File", join(root, "tools/e2e/desk.ps1")], { stdio: ["pipe", "pipe", "inherit"] });
  const lines = createInterface({ input: p.stdout });
  const waiting = [];
  lines.on("line", (l) => waiting.shift()?.(l));
  const call = (cmd) =>
    new Promise((res, rej) => {
      waiting.push((l) => {
        try { res(JSON.parse(l)); } catch { rej(new Error(`desk: ${l}`)); }
      });
      p.stdin.write(cmd + "\n");
    });
  call.close = () => { try { p.stdin.end(); p.kill(); } catch {} };
  return call;
}
const d = helper();
const sampler = helper();

// ---- results ------------------------------------------------------------------------------------
const results = [];
const near = (a, b, tol) => Math.abs(a - b) <= tol;

async function waitFor(label, read, ok, ms) {
  const t0 = Date.now();
  let last;
  while (Date.now() - t0 <= ms) {
    last = await read();
    if (ok(last)) return { ms: Date.now() - t0, last };
    await sleep(50);
  }
  throw new Error(`${label} (waited ${ms} ms; last ${JSON.stringify(last)})`);
}
const overlays = () => d("overlays");
const overlaysUp = (n, label = "the overlay opens") => waitFor(label, overlays, (o) => o.count >= n, OPEN_MS);
const overlaysGone = (label = "the overlay closes") =>
  waitFor(label, overlays, (o) => o.count === 0, 1000).catch(async (e) => {
    throw new Error(`${e.message}; still up: ${JSON.stringify((await d("overlayinfo")).windows)}`);
  });

let s; // the running Lens
let dock;
let monitors = 1;
let screen;

async function editorVisible() {
  return invoke(dock, "is_surface_visible_cmd", { label: "snip" }).catch(() => false);
}
async function closeEditor() {
  await invoke(dock, "snip_close").catch(() => {});
  await sleep(200);
}
async function cleanup() {
  if ((await overlays()).count) {
    await d("key 27");
    await sleep(300);
  }
  await closeEditor();
  await d("notepad close");
}

/** Runs one promise under the freeze detector. */
async function promise(id, text, fn, sampleMs = 7000) {
  if (ONLY.length && !ONLY.includes(id)) return;
  await d("clipclear");
  const logFrom = s.logs.join("").length;
  const fz = sampler(`freeze ${sampleMs}`);
  const t0 = Date.now();
  let ok = true;
  let detail = "";
  try {
    detail = (await fn()) || "";
  } catch (e) {
    ok = false;
    detail = String(e?.message || e);
  }
  const f = await fz;
  const frozen = [];
  if (f.hung) frozen.push(`${f.hung} sample(s) where a window did not answer within 2 s`);
  if (f.mainMaxMs > MAIN_REPLY_MS) frozen.push(`Lens's main thread took ${f.mainMaxMs} ms to answer (budget ${MAIN_REPLY_MS})`);
  if (f.overlaySeen && f.overlayMaxMs > OVERLAY_REPLY_MS) frozen.push(`the overlay took ${f.overlayMaxMs} ms to answer (budget ${OVERLAY_REPLY_MS})`);
  if (f.maxGapMs > SAMPLER_GAP_MS) frozen.push(`the desktop stalled the sampler for ${f.maxGapMs} ms`);
  if (frozen.length) {
    ok = false;
    detail = `${detail ? detail + "; " : ""}FREEZE: ${frozen.join("; ")}`;
  }
  results.push({ id, promise: text, ok, detail, ms: Date.now() - t0, freeze: f });
  console.log(`${ok ? "PASS" : "FAIL"} ${text}${detail ? ` — ${detail}` : ""}\n     freeze detector: ${JSON.stringify(f)}`);
  // What Snip itself said meanwhile (overlay outcome, clipboard and editor timings, errors).
  const newLines = s.logs.join("").slice(logFrom).split(/\r?\n/);
  const said = newLines.filter((l) => /Lens Snip/.test(l));
  // Anything bad Lens logged during this promise counts against it (the final log check covers
  // the rest of the run).
  const bad = newLines.filter((l) => BAD.some((re) => re.test(l)));
  if (bad.length && ok) {
    ok = false;
    results[results.length - 1].ok = false;
    results[results.length - 1].detail = `${detail ? detail + "; " : ""}LOG: ${bad.slice(0, 3).join(" | ")}`;
    console.log(`     ^ now FAIL: Lens logged ${bad.length} bad line(s) during it`);
  }
  for (const l of bad.slice(0, 4)) console.log(`     lens!: ${l.trim().slice(0, 240)}`);
  for (const l of said.slice(-12)) console.log(`     lens: ${l.trim().slice(0, 240)}`);
  if (!ok) await d(`shot ${join(outDir, `snip-fail-${id}.png`)}`).catch(() => {});
  await cleanup().catch(() => {});
}

/** The toolbar's buttons on a 100 % display (snip/overlay.rs `toolbar_layout`). */
function toolbar(mon) {
  const widths = [96, 80, 100, 88, 88, 80];
  const total = widths.reduce((a, b) => a + b, 0) + 2 * 5 + 2 * 14 + 40;
  let x = mon.x + Math.floor((mon.w - total) / 2);
  const top = mon.y + 18;
  const out = [];
  widths.forEach((w, i) => {
    out.push({ x: x + w / 2, y: top + 18 });
    x += w + 2;
    if (i === 3) x += 12;
  });
  x += 12;
  out.push({ x: x + 20, y: top + 18 }); // ✕
  const [rect, win, full, free, scroll, record, close] = out;
  return { rect, win, full, free, scroll, record, close };
}

// ---- the run -------------------------------------------------------------------------------------
s = await startLens();
dock = await page(s, "dock");
screen = await d("screen");
const virt = await d("virtual");
const st = await invoke(dock, "snip_status");
await invoke(dock, "snip_set_settings", { settings: { ...st.settings, enabled: true, defaultMode: "region", delaySeconds: 0, afterCapture: "studio" } });
// Turning Snip on prepares its editor window in the background; let that finish first.
await sleep(6000);
console.log(`Lens Snip on ${screen.w}×${screen.h} (virtual ${virt.w}×${virt.h})`);
const setupLog = s.logs.join("");

await promise("shortcut", "The shortcut opens Snip at once over every display, and Esc gets out", async () => {
  await d("hotkey");
  const up = await overlaysUp(monitors, "the shortcut opened no overlay");
  monitors = Math.max(monitors, up.last.count);
  await sleep(300);
  await d(`shot ${join(outDir, "snip-overlay.png")}`);
  await d("key 27");
  await overlaysGone("Esc did not close the overlay");
  if (await editorVisible()) throw new Error("the editor opened after Esc");
  if ((await d("clip")).image) throw new Error("Esc put a picture on the clipboard");
  return `overlay up in ${up.ms} ms`;
});

await promise("rectangle", "Clicking Snip, a rectangle drag snips exactly that area to the clipboard and opens the editor", async () => {
  await invoke(dock, "snip_start", { mode: "region", delay: 0 });
  const up = await overlaysUp(1);
  await d("move 300 330");
  await sleep(100);
  await d(`shot ${join(outDir, "snip-before-drag.png")}`);
  await d("drag 300 330 700 590 12 15");
  await overlaysGone("the overlay stayed up after the drag");
  const clip = await waitFor("no picture on the clipboard", () => d("clip"), (c) => c.image, 2000);
  if (clip.last.w !== 401 || clip.last.h !== 261) throw new Error(`clipboard picture is ${clip.last.w}×${clip.last.h}, expected 401×261`);
  await waitFor("the editor did not open", editorVisible, (v) => v === true, 4000);
  const ed = await page(s, "snip");
  const title = await ed.waitForSelector(".snip-studio .snip-title", { timeout: 5000 }).then((h) => h.textContent());
  if (!/401 × 261/.test(title || "")) throw new Error(`editor title says "${title}"`);
  return `overlay up in ${up.ms} ms; clipboard 401×261; editor shows ${title?.trim()}`;
});

await promise("editor", "The editor is a normal window with markup and blur, undo, Magic and copy", async () => {
  await invoke(dock, "snip_start", { mode: "region", delay: 0 });
  await overlaysUp(1);
  await d("drag 200 200 760 560 12 15");
  await overlaysGone();
  await waitFor("the editor did not open", editorVisible, (v) => v === true, 4000);
  const ed = await page(s, "snip");
  await ed.waitForSelector(".snip-studio.fill", { timeout: 5000 });
  const box = await ed.locator(".snip-canvas-wrap > svg").boundingBox();
  if (!box) throw new Error("no drawing surface");
  for (const [key, label] of [["a", "Arrow"], ["b", "Blur"], ["r", "Box"]]) {
    await ed.keyboard.press(key);
    const pressed = await ed.locator(`button[aria-label="${label}"]`).getAttribute("aria-pressed");
    if (pressed !== "true") throw new Error(`${label} (${key.toUpperCase()}) did not pick the tool`);
    const y = box.y + box.height * (label === "Arrow" ? 0.3 : label === "Blur" ? 0.5 : 0.7);
    await ed.mouse.move(box.x + box.width * 0.2, y);
    await ed.mouse.down();
    await ed.mouse.move(box.x + box.width * 0.6, y + 30, { steps: 6 });
    await ed.mouse.up();
  }
  if (await ed.locator('button[aria-label="Undo"]').isDisabled()) throw new Error("drawing left nothing to undo");
  await ed.locator('button[aria-label="Undo"]').click();
  await ed.locator('section[aria-label="Magic"]').waitFor({ timeout: 3000 });
  await ed.waitForFunction(() => !document.querySelector('section[aria-label="Magic"]')?.textContent?.includes("Reading"), null, { timeout: 15000 }).catch(() => {});
  const magic = (await ed.locator('section[aria-label="Magic"]').textContent()) || "";
  await ed.screenshot({ path: join(outDir, "snip-editor.png") });
  await d("clipclear");
  await ed.keyboard.press("1"); // Copy
  const clip = await waitFor("Copy put nothing on the clipboard", () => d("clip"), (c) => c.image, 3000);
  const w = await d("win Lens Snip");
  // The real keyboard, not the page's: the editor must have the keyboard focus, like Snipping Tool.
  const front = await d("fg");
  if (!/Lens Snip/.test(front.title)) throw new Error(`the editor is not in front ("${front.title}" is), so Esc and the tool keys go elsewhere`);
  await d("key 27");
  const gone = await waitFor("Esc (real keyboard) did not close the editor", editorVisible, (v) => v === false, 1000);
  return `drew arrow, blur, box; undo works; Magic: "${magic.replace(/\s+/g, " ").trim().slice(0, 80)}"; copy ${clip.last.w}×${clip.last.h}; window ${w.w}×${w.h}; Esc closed it in ${gone.ms} ms`;
});

await promise("window", "Window mode snips the window you click", async () => {
  await d("notepad normal");
  await sleep(800);
  const fg = await d("fg");
  await invoke(dock, "snip_start", { mode: "window", delay: 0 });
  await overlaysUp(1);
  await d(`move ${fg.x + Math.floor(fg.w / 2)} ${fg.y + Math.floor(fg.h / 2)}`);
  await sleep(150);
  await d(`shot ${join(outDir, "snip-window-hover.png")}`);
  await d(`click ${fg.x + Math.floor(fg.w / 2)} ${fg.y + Math.floor(fg.h / 2)}`);
  await overlaysGone();
  const clip = await waitFor("no picture on the clipboard", () => d("clip"), (c) => c.image, 2000);
  const exp = { w: Math.min(fg.w, virt.x + virt.w - fg.x), h: Math.min(fg.h, virt.y + virt.h - fg.y) };
  if (!near(clip.last.w, exp.w, 2) || !near(clip.last.h, exp.h, 2)) throw new Error(`clipboard ${clip.last.w}×${clip.last.h}, window ${exp.w}×${exp.h} ("${fg.title}")`);
  return `"${fg.title}" ${clip.last.w}×${clip.last.h}`;
});

await promise("fullscreen", "Full screen snips the screen you click, and Enter snips every screen", async () => {
  await invoke(dock, "snip_start", { mode: "monitor", delay: 0 });
  await overlaysUp(1);
  await d(`click ${screen.x + 200} ${screen.y + screen.h - 200}`);
  await overlaysGone();
  const one = await waitFor("no picture after clicking a screen", () => d("clip"), (c) => c.image, 2000);
  if (one.last.w !== screen.w || one.last.h !== screen.h) throw new Error(`one screen gave ${one.last.w}×${one.last.h}, expected ${screen.w}×${screen.h}`);
  await closeEditor();
  await d("clipclear");
  await invoke(dock, "snip_start", { mode: "monitor", delay: 0 });
  await overlaysUp(1);
  await d("key 13");
  await overlaysGone();
  const all = await waitFor("no picture after Enter", () => d("clip"), (c) => c.image, 2000);
  if (all.last.w !== virt.w || all.last.h !== virt.h) throw new Error(`all screens gave ${all.last.w}×${all.last.h}, expected ${virt.w}×${virt.h}`);
  return `one screen ${one.last.w}×${one.last.h}; all ${all.last.w}×${all.last.h}`;
});

await promise("freeform", "Freeform snips around what you draw", async () => {
  await invoke(dock, "snip_start", { mode: "freeform", delay: 0 });
  await overlaysUp(1);
  await d("lasso 500 450 120");
  await overlaysGone();
  const clip = await waitFor("no picture on the clipboard", () => d("clip"), (c) => c.image, 2000);
  if (!near(clip.last.w, 241, 3) || !near(clip.last.h, 241, 3)) throw new Error(`lasso gave ${clip.last.w}×${clip.last.h}, expected about 241×241`);
  return `${clip.last.w}×${clip.last.h}`;
});

await promise("toolbar", "The toolbar switches modes, and its ✕ cancels", async () => {
  const tb = toolbar(screen);
  await d("notepad normal");
  await sleep(800);
  const fg = await d("fg");
  await invoke(dock, "snip_start", { mode: "region", delay: 0 });
  await overlaysUp(1);
  await d(`click ${tb.win.x} ${tb.win.y}`);
  await sleep(150);
  await d(`shot ${join(outDir, "snip-toolbar-window.png")}`);
  await d(`click ${fg.x + Math.floor(fg.w / 2)} ${fg.y + Math.floor(fg.h / 2)}`);
  await overlaysGone("clicking a window after picking Window from the toolbar snipped nothing");
  const clip = await waitFor("no picture on the clipboard", () => d("clip"), (c) => c.image, 2000);
  if (!near(clip.last.w, fg.w, 2)) throw new Error(`toolbar Window mode gave ${clip.last.w}×${clip.last.h}, window is ${fg.w}×${fg.h}`);
  await closeEditor();
  await d("clipclear");
  await invoke(dock, "snip_start", { mode: "region", delay: 0 });
  await overlaysUp(1);
  await d(`click ${tb.close.x} ${tb.close.y}`);
  await overlaysGone("✕ did not cancel");
  if ((await d("clip")).image || (await editorVisible())) throw new Error("✕ snipped anyway");
  return "Window button then a click took the window; ✕ cancelled";
});

await promise("rightclick", "A right-click cancels", async () => {
  await invoke(dock, "snip_start", { mode: "region", delay: 0 });
  await overlaysUp(1);
  await d("rclick 400 400");
  await overlaysGone("a right-click did not cancel");
  if ((await d("clip")).image) throw new Error("a right-click snipped");
});

await promise("esc-unfocused", "Esc cancels even when another app has the keyboard", async () => {
  await invoke(dock, "snip_start", { mode: "region", delay: 0 });
  await overlaysUp(1);
  await d("notepad normal"); // takes the foreground while the overlay is up
  await sleep(500);
  await d("key 27");
  await overlaysGone("Esc did not cancel without focus");
});

await promise("game", "With a full-screen game in front, Snip takes that screen without covering the game", async () => {
  try {
    await d("notepad normal");
    await sleep(800);
    const g = await d("game");
    if (!g.ok) throw new Error(`could not open the stand-in game: ${g.error}`);
    await d("hotkey");
    await sleep(800);
    const o = await overlays();
    if (o.count) throw new Error(`an overlay opened over the game (${o.count} window(s))`);
    const clip = await waitFor("no picture of the game's screen on the clipboard", () => d("clip"), (c) => c.image, 2000);
    if (clip.last.w !== screen.w || clip.last.h !== screen.h) throw new Error(`clipboard ${clip.last.w}×${clip.last.h}, screen ${screen.w}×${screen.h}`);
    const front = await d("fg");
    if (!/Notepad/.test(front.title)) throw new Error(`the game lost the foreground to "${front.title}"`);
    if (await editorVisible()) throw new Error("the editor opened over the game");
    return `screen ${clip.last.w}×${clip.last.h} on the clipboard; the game kept the foreground`;
  } finally {
    await d("notepad close");
    await sleep(300);
  }
});

await promise("one-at-a-time", "Pressing the shortcut again and again opens one overlay, not a pile", async () => {
  for (let i = 0; i < 5; i++) {
    await d("hotkey");
    await sleep(60);
  }
  await overlaysUp(1);
  await sleep(800);
  const o = await overlays();
  if (o.count > monitors) throw new Error(`${o.count} overlay windows for ${monitors} display(s): ${JSON.stringify((await d("overlayinfo")).windows)}`);
  await d("key 27");
  await overlaysGone();
  await sleep(500);
  if ((await overlays()).count) throw new Error("another overlay opened after Esc");
  return `${o.count} window(s) for ${monitors} display(s)`;
});

await promise("repeat", "Twenty snips in a row: every one opens at once and the desktop never freezes", async () => {
  const times = [];
  for (let i = 0; i < 20; i++) {
    const t0 = Date.now();
    await invoke(dock, "snip_start", { mode: "region", delay: 0 });
    await overlaysUp(1);
    times.push(Date.now() - t0);
    if (i % 2) {
      await d(`drag ${200 + i * 5} 300 ${500 + i * 5} 500 4 10`);
      await overlaysGone();
      await closeEditor();
    } else {
      await d("key 27");
      await overlaysGone();
    }
  }
  return `open times ${Math.min(...times)}–${Math.max(...times)} ms`;
}, 45000);

// The log: nothing that means a frozen or broken desktop.
await promise("log", "Lens's log stays clean through all of it", async () => {
  const isBad = (l) => BAD.some((re) => re.test(l));
  const early = setupLog.split(/\r?\n/).filter(isBad).map((l) => `[while Lens started, before any snip] ${l}`);
  const later = s.logs.join("").slice(setupLog.length).split(/\r?\n/).filter(isBad);
  const bad = [...early, ...later];
  if (bad.length) throw new Error(bad.slice(0, 8).join(" | "));
}, 500);

await quit(s);
d.close();
sampler.close();

const passed = results.filter((r) => r.ok).length;
const score = results.length ? Math.round((passed / results.length) * 100) : 0;
writeFileSync(join(outDir, "snip.json"), JSON.stringify({ score, results }, null, 2));
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `### Lens Snip: truth score ${score}% (${passed}/${results.length})\n\n| Promise | Result | Freeze detector (main / overlay / gap ms) |\n|---|---|---|\n${results
      .map((r) => `| ${r.promise} | ${r.ok ? "pass" : `FAIL: ${r.detail}`} | ${r.freeze.mainMaxMs} / ${r.freeze.overlayMaxMs} / ${r.freeze.maxGapMs} |`)
      .join("\n")}\n`,
  );
}
console.log(`\nLens Snip truth score: ${score}% (${passed} of ${results.length} promises held)`);
process.exit(passed === results.length ? 0 : 1);
