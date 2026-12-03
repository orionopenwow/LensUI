// Makes the picture the Magic snip demo's Snip studio opens on (docs/media/snip-grab.webp, copied into the site at build): exactly
// the part of the real Lens Browser page under the demo's selection, so the studio shows what was grabbed.
// The demo (docs/site/js/exhibits.js, magic()) drags from A = [300, 150] to B = [720, 420] on a 1180 × 640
// stage whose page frame sits 24 px in on every side (css: .mx-target), so the frame is 1132 × 592 and the
// grab is x 276, y 126, 420 × 270 in it. Re-run after changing the browser fixture or those numbers:
//   node tools/site/build.mjs && node tools/site/shoot-snip-grab.mjs
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url));
const site = resolve(here, "../../docs/site");
const { chromium } = await import(process.env.PARITY_PLAYWRIGHT ? pathToFileURL(process.env.PARITY_PLAYWRIGHT).href : "playwright");
export const GRAB = { frame: { width: 1132, height: 592 }, x: 276, y: 126, w: 420, h: 270 };

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^([/\\])+/, "");
  try { const body = await readFile(join(site, path)); res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end(); }
}).listen(0);
const port = server.address().port;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: GRAB.frame, deviceScaleFactor: 2, colorScheme: "dark" });
await page.goto(`http://localhost:${port}/live/app/browser.html?site=1&scene=frame`, { waitUntil: "networkidle" });
await page.waitForTimeout(800);
const png = join(here, ".cache/snip-grab.png");
await page.screenshot({ path: png, clip: { x: GRAB.x, y: GRAB.y, width: GRAB.w, height: GRAB.h } });
await browser.close();
server.close();
const out = resolve(here, "../../docs/media/snip-grab.webp");
execFileSync("python3", ["-c", "import sys; from PIL import Image; Image.open(sys.argv[1]).save(sys.argv[2], 'WEBP', quality=86, method=6)", png, out]);
console.log(`[snip-grab] ${out}`);
