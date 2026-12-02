// Wallpaper on every screen: the "Your screens" picker in Settings and the spanning wallpaper.
//   node tools/parity/build.mjs && node tools/parity/screens/shoot.mjs
// Shots land in tools/parity/screens/shots/. Fails on any page error.
import { createRequire } from "node:module";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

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
// Drawn as SVG so the shoot needs nothing beyond Node: sky, sun, three ridges and a faint grid
// every 1000 px, so continuity across screens is easy to check.
writeFileSync(join(out, "wp/panorama.svg"), panorama());
function panorama() {
  const W = 8640, H = 2780;
  const ridge = (i, base, amp) => {
    let d = `M0 ${H}`;
    for (let x = 0; x <= W; x += 40) {
      const y = H * base - amp * H * (0.5 + 0.5 * Math.sin(x / (700 + 300 * i) + i)) * (0.6 + 0.4 * Math.sin(x / 2300 + i * 2));
      d += ` L${x} ${y.toFixed(1)}`;
    }
    return `${d} L${W} ${H} Z`;
  };
  const grid = Array.from({ length: Math.ceil(W / 1000) }, (_, k) => `<line x1="${k * 1000}" y1="0" x2="${k * 1000}" y2="${H}" stroke="#fff" stroke-width="3"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1e285a"/><stop offset="1" stop-color="#e6a096"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#s)"/><circle cx="${W * 0.62}" cy="${H * 0.42}" r="260" fill="#ffd696"/><path d="${ridge(0, 0.62, 0.16)}" fill="#463c6e"/><path d="${ridge(1, 0.74, 0.12)}" fill="#2d2650"/><path d="${ridge(2, 0.86, 0.08)}" fill="#161228"/>${grid}</svg>`;
}

// Module scripts need http (not file://), like tools/parity/shoot.mjs.
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };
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
  // The wallpaper page reads its own window label the way Tauri hands it over.
  const label = new URLSearchParams(url).get("label");
  if (label) await p.addInitScript((l) => { window.__TAURI_INTERNALS__ = { metadata: { currentWindow: { label: l } } }; }, label);
  p.on("pageerror", (e) => errors.push(`${url}: ${e.message}`));
  p.on("console", (m) => m.type() === "error" && !/Failed to load resource/.test(m.text()) && errors.push(`${url}: ${m.text()}`));
  await p.goto(`${base}?${url}`);
  await p.waitForTimeout(900);
  return { p, ctx };
}

// 1. Settings › Appearance › Wallpaper, each mode, dark and light.
for (const [preset, tag] of [["", "dark"], ["alabaster-daylight", "light"]]) {
  for (const mode of ["same", "span", "each"]) {
    const file = mode === "span" ? "panorama.svg" : "look-dune-dusk.webp";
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
// A quarter of each screen's CSS size is enough to check the slices line up (spanBox works from
// the window's own size), and keeps this step quick.
const wins = [
  ["wallpaper-m2560_m517", 2560 / 4, 1440 / 4, 1],
  ["wallpaper", 1920 / 4, 1080 / 4, 1],
  ["wallpaper-1920_0", Math.round(3840 / 1.75 / 4), Math.round(2160 / 1.75 / 4), 1.75],
];
for (const [label, w, h, scale] of wins) {
  const { p, ctx } = await page(`surface=wallpaper&label=${label}&wpfile=panorama.svg&wpmode=span`, w, h, scale);
  await p.waitForTimeout(300);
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
