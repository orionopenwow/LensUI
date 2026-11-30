// Screenshots Lens Magic (docs/LENS_MAGIC.md): the flyout for a browser, a code editor, a terminal
// and no app, with a question typed (Guide answers + "Ask Lens"), and the shortcuts sheet; plus the
// Top Bar with its orb, in a dark and a light theme. Fails on page errors or missing parts.
// Run after `node tools/parity/build.mjs`. Output: tools/parity/lensmagic/shots (or $LENSMAGIC_SHOTS).
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "out");
const shots = process.env.LENSMAGIC_SHOTS || join(here, "shots");
await mkdir(shots, { recursive: true });
const { chromium } = await import(process.env.ROBUST_PLAYWRIGHT || "playwright");

const PRESETS = (process.env.PARITY_PRESETS || "obsidian,alabaster-daylight").split(",");
const SCENES = [
  { id: "browser", app: "browser", expect: [".lmg", ".lmg-cmd", ".lmg-winbar", ".lmg-quick .lmg-tile", '.lmg-ctx:has-text("Edge")'] },
  { id: "code", app: "code", expect: ['.lmg-cmd:has-text("Review code")', '.lmg-ctx:has-text("VS Code")'] },
  { id: "terminal", app: "terminal", expect: ['.lmg-cmd:has-text("Explain this error")'] },
  { id: "desktop", app: "none", expect: ['.lmg-ctx:has-text("Your desktop")', ".lmg-cmd"], absent: [".lmg-winbar"] },
  { id: "ask", app: "browser", type: "change my mouse pointer", expect: [".lmg-row-ask", '.lmg-h:has-text("From the Guide")'] },
  { id: "shortcuts", app: "browser", click: '.lmg-foot-btn:has-text("Shortcuts")', expect: [".lmg-keys kbd", '[role="switch"][aria-label="Show tips and first-time hints"]'] },
];
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };
const srv = createServer(async (q, r) => {
  const p = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)).replace(/^([/\\])+/, "");
  try {
    r.writeHead(200, { "content-type": T[extname(p)] || "application/octet-stream" }).end(await readFile(join(out, p)));
  } catch {
    r.writeHead(404).end();
  }
});
await new Promise((r) => srv.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${srv.address().port}`;
const browser = await chromium.launch();
const report = [];
const scale = Number(process.env.SHOT_SCALE || 2);
for (const preset of PRESETS) {
  for (const sc of SCENES) {
    const pg = await browser.newPage({ viewport: { width: 420, height: 620 }, deviceScaleFactor: scale });
    const errors = [];
    pg.on("pageerror", (e) => errors.push(e.message));
    await pg.goto(`${base}/harness.html?surface=lensmagic&preset=${preset}&magicapp=${sc.app}`);
    await pg.waitForTimeout(900);
    if (sc.type) await pg.locator(".lmg-ask input").fill(sc.type);
    if (sc.click) await pg.locator(sc.click).first().click({ timeout: 3000 }).catch((e) => errors.push(`click: ${e.message.slice(0, 80)}`));
    await pg.waitForTimeout(400);
    for (const sel of sc.expect) if (!(await pg.locator(sel).count())) errors.push(`missing ${sel}`);
    for (const sel of sc.absent ?? []) if (await pg.locator(sel).count()) errors.push(`should not show ${sel}`);
    await pg.screenshot({ path: join(shots, `${preset}-${sc.id}.png`) });
    report.push({ preset, scene: sc.id, ok: !errors.length, errors });
    console.log(`${errors.length ? "FAIL" : "ok  "} ${preset} ${sc.id}${errors.length ? " " + errors.join(" | ") : ""}`);
    await pg.close();
  }
  // The Top Bar's right end with the orb.
  const pg = await browser.newPage({ viewport: { width: 1280, height: 60 }, deviceScaleFactor: scale });
  const errors = [];
  pg.on("pageerror", (e) => errors.push(e.message));
  await pg.goto(`${base}/harness.html?surface=topbar&preset=${preset}`);
  await pg.waitForTimeout(900);
  if (!(await pg.locator(".lmg-topbar-btn .lens-cloud").count())) errors.push("missing the Lens Magic orb");
  await pg.screenshot({ path: join(shots, `${preset}-topbar.png`) });
  report.push({ preset, scene: "topbar", ok: !errors.length, errors });
  console.log(`${errors.length ? "FAIL" : "ok  "} ${preset} topbar${errors.length ? " " + errors.join(" | ") : ""}`);
  await pg.close();
}
await browser.close();
srv.close();
await writeFile(join(shots, "report.json"), JSON.stringify(report, null, 2));
if (report.some((r) => !r.ok)) process.exit(1);
