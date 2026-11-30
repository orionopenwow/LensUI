// PC-side screenshots for Lens Mobile: Settings › Lens Mobile (pairing code, phones, gestures,
// practice) and the Lens Arcade (lobby and each game being played with the keyboard).
// Run after `node tools/parity/build.mjs`.
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "out");
const shots = process.argv[2] || join(here, "shots");
await mkdir(shots, { recursive: true });
const pwPath = process.env.ROBUST_PLAYWRIGHT;
const { chromium } = pwPath ? await import(pathToFileURL(pwPath).href) : createRequire(import.meta.url)("playwright");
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
let failed = 0;
async function shot(name, url, { w = 1100, h = 900, act, scale = 2 } = {}) {
  const pg = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  const errors = [];
  pg.on("pageerror", (e) => errors.push(e.message));
  await pg.goto(`${base}/harness.html?${url}`);
  await pg.waitForTimeout(900);
  if (act) await act(pg);
  await pg.screenshot({ path: join(shots, `${name}.png`) });
  if (errors.length || (await pg.locator(".sh-crash").count())) {
    failed++;
    console.log("FAIL", name, errors.join(" | "));
  } else console.log("ok  ", name);
  await pg.close();
}
await shot("pc-settings-pair", "surface=settings&preset=obsidian&tab=mobile&mobile=pair&gestures=on");
await shot("pc-settings-gestures", "surface=settings&preset=obsidian&tab=mobile&mobile=on&gestures=on", {
  act: async (pg) => {
    await pg.evaluate(() => document.querySelector('[data-section="gestures"]')?.scrollIntoView());
    await pg.waitForTimeout(200);
  },
});
await shot("pc-settings-light", "surface=settings&preset=alabaster-daylight&tab=mobile&mobile=on");
await shot("pc-arcade-lobby", "surface=arcade&preset=obsidian&mobile=on", { w: 1280, h: 800 });
const play = (card, keys) => async (pg) => {
  await pg.$eval(`.arc-card-${card}`, (el) => el.click());
  for (const [k, ms] of keys) {
    await pg.keyboard.down(k);
    await pg.waitForTimeout(ms);
    await pg.keyboard.up(k);
  }
};
await shot("pc-arcade-stars", "surface=arcade&preset=obsidian&mobile=on", { w: 1280, h: 800, act: play("stars", [["ArrowLeft", 500], ["ArrowRight", 1400], ["ArrowLeft", 700]]) });
await shot("pc-arcade-duel", "surface=arcade&preset=obsidian&mobile=on", { w: 1280, h: 800, act: play("duel", [["ArrowUp", 400], ["ArrowDown", 2400]]) });
await shot("pc-arcade-says", "surface=arcade&preset=obsidian&mobile=on", { w: 1280, h: 800, act: play("says", [["Shift", 1200]]) });
await browser.close();
srv.close();
process.exit(failed ? 1 : 0);
