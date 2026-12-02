// Wallpaper on every screen: the "Your screens" picker in Settings and the spanning wallpaper.
//   node tools/parity/build.mjs && node tools/parity/screens/shoot.mjs
// Shots land in tools/parity/screens/shots/. Fails on any page error.
import { createRequire } from "node:module";
import { copyFileSync, mkdirSync, existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

// Playwright from the repo, or a global install (NODE_PATH), like the other parity scripts.
const { chromium } = await import("playwright").catch(() => createRequire(import.meta.url)("playwright"));
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../..");
const out = join(root, "tools/parity/out");
const shots = join(here, "shots");
mkdirSync(shots, { recursive: true });
mkdirSync(join(out, "wp"), { recursive: true });
for (const n of ["look-dune-dusk", "look-frost-bloom", "look-aqua-swoosh", "look-ember-coals"]) {
  copyFileSync(join(root, "docs/media/looks", `${n}.webp`), join(out, "wp", `${n}.webp`));
}
// A wide picture for "One across all" (8640 × 2780, bigger than the 8320 × 2677 desk).
if (!existsSync(join(out, "wp/panorama.jpg"))) execFileSync("python3", [join(here, "panorama.py"), join(out, "wp/panorama.jpg")]);

// Module scripts need http (not file://), like tools/parity/shoot.mjs.
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg" };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^([/\\])+/, "");
  const file = join(out, path);
  if (!file.startsWith(out)) return res.writeHead(403).end();
  try {
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" }).end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/harness.html`;
const errors = [];
const browser = await chromium.launch();

async function page(url, w, h, scale = 1) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(`${url}: ${e.message}`));
  p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errors.push(`${url}: ${m.text()}`));
  await p.goto(`${base}?${url}`);
  await p.waitForTimeout(900);
  return { p, ctx };
}

// 1. Settings › Appearance › Wallpaper, each mode, dark and light.
for (const [preset, tag] of [["", "dark"], ["alabaster-daylight", "light"]]) {
  for (const mode of ["same", "span", "each"]) {
    const file = mode === "span" ? "panorama.jpg" : "look-dune-dusk.webp";
    const { p, ctx } = await page(`surface=settings&tab=theme&screens=3&wpfile=${file}&wpmode=${mode}${preset ? `&preset=${preset}` : ""}`, 760, 900, 2);
    await p.getByRole("button", { name: /^Wallpaper/ }).first().click().catch(() => errors.push("no Wallpaper section"));
    await p.waitForTimeout(700);
    if (mode === "each") await p.locator(".wps-screen").nth(2).click();
    await p.waitForTimeout(300);
    const el = p.locator(".wps").first();
    if (!(await el.count())) errors.push(`${mode}/${tag}: picker missing`);
    else {
      await el.scrollIntoViewIfNeeded();
      const card = p.locator(".cc-card", { has: p.locator(".wps") }).first();
      await card.screenshot({ path: join(shots, `settings-${mode}-${tag}.png`) });
    }
    await ctx.close();
  }
}

// 2. One picture across three screens: each screen's own window, at its own size.
const wins = [
  ["wallpaper-m2560_m517", 2560, 1440, 1],
  ["wallpaper", 1920, 1080, 1],
  ["wallpaper-1920_0", Math.round(3840 / 1.75), Math.round(2160 / 1.75), 1.75],
];
for (const [label, w, h, scale] of wins) {
  const { p, ctx } = await page(`surface=wallpaper&label=${label}&wpfile=panorama.jpg&wpmode=span`, w, h, scale);
  await p.waitForTimeout(600);
  await p.screenshot({ path: join(shots, `span-${label}.png`) });
  await ctx.close();
}
await browser.close();
server.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(`[screens] shots in ${shots}`);
