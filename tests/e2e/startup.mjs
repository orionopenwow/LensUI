// Start-up smoke (DESIGN.md "Quality assurance"): starts the real Lens exe a few times and fails
// unless every start takes over the desktop cleanly (loading bar, then the Dock, Top Bar and
// desktop tab together, every page ready) within the time budget.
//
//   node tests/e2e/startup.mjs                     debug E2E build (src-tauri/target/debug)
//   LENS_EXE=src-tauri/target/release/lens-ui.exe node tests/e2e/startup.mjs   the build that ships
//
// It reads Lens's own log only (stderr for a debug build, %APPDATA%\LensUI\logs\lens.log for a
// release build), so it needs no DevTools port and runs on the exact exe the main channel
// publishes. One of the starts runs with every CPU core busy, like a PC compiling an update
// (Campton's PC, 2026-12-01: an update compile made the load guard give up on the Dock and Top
// Bar and bring the Windows taskbar back). That start may be slower, but must never give up.
//
// Env: LENS_EXE, STARTUP_RUNS (default 3 normal starts), STARTUP_BUDGET_MS (default 20000: the
// Dock and Top Bar must report ready this long after the exe starts), STARTUP_BUSY_BUDGET_MS
// (default 60000), STARTUP_BUSY=0 to skip the busy start.
import { spawn, execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync, writeFileSync, mkdirSync, appendFileSync } from "node:fs";
import { cpus } from "node:os";
import { join, resolve } from "node:path";
import { Worker } from "node:worker_threads";

const root = resolve(import.meta.dirname, "../..");
const EXE = resolve(process.env.LENS_EXE || join(root, "src-tauri/target/debug/lens-ui.exe"));
const RUNS = Number(process.env.STARTUP_RUNS || 3);
const BUDGET = Number(process.env.STARTUP_BUDGET_MS || 20000);
const BUSY_BUDGET = Number(process.env.STARTUP_BUSY_BUDGET_MS || 60000);
const BUSY = process.env.STARTUP_BUSY !== "0";
const LOG = join(process.env.APPDATA || "", "LensUI", "logs", "lens.log");
const OUT = join(root, "tests/e2e/out");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Lines that mean a start went wrong, even if the Dock came up in the end.
const BAD = [
  /did not load; keeping it hidden/,
  /stopped answering/,
  /The load guard gave up/,
  /Could not watch the (dock|topbar) page/,
  /panicked at/,
  /The start-up bar could not open/,
];
// The moment Lens takes over the desktop (app::loadguard reveal): every page ready, shown together.
const READY = /Lens takes over the desktop after [\d.]+s \((\d+) of (\d+) pages ready\)/;

function logSize() {
  try { return statSync(LOG).size; } catch { return 0; }
}
function logSince(offset) {
  try { return readFileSync(LOG).subarray(offset).toString("utf8"); } catch { return ""; }
}
function killLens() {
  try { execFileSync("taskkill", ["/F", "/IM", "lens-ui.exe"], { stdio: "ignore" }); } catch {}
}

function busyCpu() {
  const code = "const end = Date.now() + 120000; while (Date.now() < end) { Math.sqrt(Math.random()); }";
  return cpus().map(() => new Worker(code, { eval: true }));
}

async function start(label, budget) {
  killLens();
  await sleep(1500);
  const offset = logSize();
  const out = [];
  const t0 = Date.now();
  const proc = spawn(EXE, [], {
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, LENS_SAFE_MODE_CHOICE: "normal" },
  });
  proc.stdout.on("data", (b) => out.push(String(b)));
  proc.stderr.on("data", (b) => out.push(String(b)));
  let readyMs = null;
  let partial = null;
  const text = () => out.join("") + logSince(offset);
  // Wait past the budget too, so a slow start is reported with its real time.
  const limit = Math.max(budget * 2, budget + 30000);
  while (Date.now() - t0 < limit) {
    if (proc.exitCode !== null) break;
    const m = READY.exec(text());
    if (m) { readyMs = Date.now() - t0; partial = m[1] !== m[2] ? `${m[1]} of ${m[2]} pages ready` : null; break; }
    await sleep(100);
  }
  // Let the load guard finish its first look, so a page that dies right after start is caught.
  if (readyMs !== null) await sleep(5000);
  const all = text();
  const bad = all.split(/\r?\n/).filter((l) => BAD.some((re) => re.test(l)));
  const exited = proc.exitCode;
  killLens();
  const ok = readyMs !== null && readyMs <= budget && !partial && bad.length === 0 && exited === null;
  const why = [];
  if (exited !== null) why.push(`Lens exited early (code ${exited})`);
  if (readyMs === null) why.push(`Lens never took over the desktop within ${limit} ms`);
  else if (readyMs > budget) why.push(`ready after ${readyMs} ms, over the ${budget} ms budget`);
  if (partial) why.push(`Lens took over the desktop with only ${partial}`);
  for (const l of bad) why.push(`log: ${l.trim()}`);
  console.log(`${ok ? "PASS" : "FAIL"} ${label}: ${readyMs === null ? "never ready" : `${readyMs} ms`}${why.length ? `\n    ${why.join("\n    ")}` : ""}`);
  if (!ok) console.log(`---- log tail (${label}) ----\n${all.split(/\r?\n/).slice(-60).join("\n")}\n----`);
  return { label, ok, readyMs, budget, problems: why };
}

if (!existsSync(EXE)) {
  console.error(`No Lens exe at ${EXE}. Build it first.`);
  process.exit(2);
}
console.log(`Start-up smoke: ${EXE}\n  ${RUNS} normal start(s) within ${BUDGET} ms${BUSY ? `, one with every core busy within ${BUSY_BUDGET} ms` : ""}`);

const results = [];
for (let i = 1; i <= RUNS; i++) results.push(await start(`start ${i}`, BUDGET));
if (BUSY) {
  const workers = busyCpu();
  try {
    results.push(await start("start with every core busy", BUSY_BUDGET));
  } finally {
    await Promise.all(workers.map((w) => w.terminate()));
  }
}

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "startup.json"), JSON.stringify({ exe: EXE, results }, null, 2));
const times = results.filter((r) => r.readyMs !== null).map((r) => `${r.label}: ${(r.readyMs / 1000).toFixed(1)} s`);
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `### Start-up smoke\n\n| Start | Ready | Budget | Result |\n|---|---|---|---|\n${results
      .map((r) => `| ${r.label} | ${r.readyMs === null ? "never" : `${(r.readyMs / 1000).toFixed(1)} s`} | ${(r.budget / 1000).toFixed(0)} s | ${r.ok ? "pass" : `FAIL: ${r.problems.join("; ")}`} |`)
      .join("\n")}\n`,
  );
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${failed.length ? `${failed.length} of ${results.length} starts failed.` : "Every start was clean."} ${times.join(", ")}`);
process.exit(failed.length ? 1 : 0);
