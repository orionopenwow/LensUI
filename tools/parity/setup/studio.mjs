// Screenshots "Make your desktop" (src/setup/DesktopStudio.tsx) at 1920×1080: each step with a
// choice made, so the live preview shows it (finish + edge, left edge, a wallpaper, a floating Top
// Bar, widgets). Fails on page errors or when the preview doesn't follow a choice.
// Run after `node tools/parity/build.mjs`. Output: tools/parity/setup/shots (or $SETUP_SHOTS).
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "out");
const shots = process.env.SETUP_SHOTS || join(here, "shots");
await mkdir(shots, { recursive: true });
const { chromium } = await import(process.env.ROBUST_PLAYWRIGHT || "playwright");
const PRESETS = (process.env.PARITY_PRESETS || "obsidian,alabaster-daylight").split(",");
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
const STEPS = [
  { step: "dock", act: async (pg) => pg.locator('.dsk-card:has-text("Islands")').click(), check: ".dsk-dock-wrap.style-islands" },
  { step: "finish", act: async (pg) => { await pg.locator('.dfk [role="radio"]').nth(3).click(); await pg.locator('.dfk-edges [role="radio"], .dfk [aria-label*="edge" i] [role="radio"]').nth(2).click().catch(() => {}); await pg.waitForTimeout(300); }, check: ".dsk-dock.df-on" },
  { step: "place", act: async (pg) => { await pg.locator('.dsk-seg-btn:has-text("Left")').click(); await pg.locator('.dsk-mon:has-text("Every display")').click(); }, check: ".dsk-dock-wrap.at-left" },
  { step: "wallpaper", act: async (pg) => pg.locator(".dsk-wall").nth(2).click(), check: "canvas.dsk-wallpaper, .dsk-wallpaper canvas" },
  { step: "topbar", act: async (pg) => pg.locator('.dsk-seg-btn:has-text("Floating")').click(), check: ".dsk-bar.is-floating" },
  { step: "widgets", act: async (pg) => { const sw = pg.locator('.dsk-switch [role="switch"]'); if ((await sw.getAttribute("aria-checked")) !== "true") await sw.click(); }, check: ".dsk-widgets" },
];
let bad = 0;
for (const preset of PRESETS) {
  const pg = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: Number(process.env.SHOT_SCALE || 1) });
  const errors = [];
  pg.on("pageerror", (e) => errors.push(e.message));
  await pg.goto(`${base}/harness.html?surface=setup&preset=${preset}&setup=first`);
  await pg.waitForTimeout(900);
  for (let i = 0; i < 6 && (await pg.locator(".wiz").getAttribute("data-setup-page")) !== "desktop"; i++) await pg.locator("[data-wiz-next]").click();
  for (const s of STEPS) {
    await pg.locator(`[data-studio-step="${s.step}"]`).click();
    await pg.waitForTimeout(250);
    await s.act(pg).catch((e) => errors.push(`${s.step}: ${e.message.slice(0, 90)}`));
    await pg.waitForTimeout(500);
    // Playwright scrolls overflow:hidden ancestors to reach a click target; a person can't, so undo it.
    await pg.evaluate(() => {
      for (const el of document.querySelectorAll(".wiz, .wiz-stage, .wiz-slide, .dsk, body, html")) {
        el.scrollTop = 0;
        el.scrollLeft = 0;
      }
    });
    if (!(await pg.locator(s.check).count())) errors.push(`${s.step}: preview missing ${s.check}`);
    await pg.screenshot({ path: join(shots, `studio-${preset}-${s.step}.png`) });
  }
  console.log(`${errors.length ? "FAIL" : "ok  "} ${preset}${errors.length ? " " + errors.join(" | ") : ""}`);
  bad += errors.length;
  await pg.close();
}
await browser.close();
srv.close();
if (bad) process.exit(1);
