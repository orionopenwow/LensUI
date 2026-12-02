// The wallpapers the theme looks wear (src/themes/looks/packs.ts → look.wallpaper), rendered by the
// real Backdrop Lab engine into docs/media/looks/<preset>.webp. "Try on the demo desk" in the site's
// "Looks people build" gallery puts the matching still behind the desk (the app plays it live).
//   node tools/parity/backdrop/build.mjs && node tools/site/shoot-look-walls.mjs
// Re-run after changing a look's wallpaper preset or the engine's look modes.
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../..");
const outDir = join(root, "docs/media/looks");
mkdirSync(outDir, { recursive: true });
const cache = join(here, ".cache");
mkdirSync(cache, { recursive: true });
await build({ entryPoints: [join(root, "src/themes/looks/packs.ts")], bundle: true, format: "esm", platform: "neutral", outfile: join(cache, "look-packs.mjs"), logLevel: "error" });
const { LOOK_PACKS } = await import(pathToFileURL(join(cache, "look-packs.mjs")).href + "?t=" + Date.now());
const { chromium } = await import(process.env.PARITY_PLAYWRIGHT ? pathToFileURL(process.env.PARITY_PLAYWRIGHT).href : "playwright");

const site = join(root, "tools/parity/backdrop/out");
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const server = createServer(async (req, res) => {
  const f = join(site, normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^[/\\]+/, ""));
  if (!f.startsWith(site)) return res.writeHead(403).end();
  try { res.writeHead(200, { "content-type": T[extname(f)] || "application/octet-stream" }).end(await readFile(f)); } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/index.html`;
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const W = 1440, H = 900;
for (const p of LOOK_PACKS) {
  const id = p.look?.wallpaper;
  if (!id) continue;
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  await page.goto(`${base}?scene=frame&id=${encodeURIComponent(id)}&w=${W}&h=${H}&t=4`);
  await page.waitForFunction(() => window.result, null, { timeout: 60000 });
  const png = (await page.screenshot()).toString("base64");
  // Chromium encodes WebP: draw the frame on a canvas and read it back.
  const webp = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width; c.height = img.height;
    c.getContext("2d").drawImage(img, 0, 0);
    return c.toDataURL("image/webp", 0.84).split(",")[1];
  }, png);
  writeFileSync(join(outDir, `${id}.webp`), Buffer.from(webp, "base64"));
  console.log(`[look-walls] ${id}.webp ${(webp.length * 0.75 / 1024).toFixed(0)} KB`);
  await page.close();
}
await browser.close();
server.close();
