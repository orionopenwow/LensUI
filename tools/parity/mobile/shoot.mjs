// Screenshots of the Lens Mobile phone page (src-tauri/src/mobile/page) with a fake PC on the
// other end of the WebSocket that speaks the real sealed protocol (seal.js).
//   ROBUST_PLAYWRIGHT=/opt/node22/lib/node_modules/playwright/index.mjs node tools/parity/mobile/shoot.mjs [outdir]
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../../..");
const pageDir = path.join(root, "src-tauri/src/mobile/page");
const out = path.resolve(process.argv[2] || path.join(here, "shots"));
fs.mkdirSync(out, { recursive: true });
const pwPath = process.env.ROBUST_PLAYWRIGHT;
const { chromium } = pwPath ? await import(pathToFileURL(pwPath).href) : createRequire(import.meta.url)("playwright");

const KEY = "A".repeat(43);
const ID = "0123456789abcdef";
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml" };

// Runs in the page before its scripts: a WebSocket that answers like Lens does.
const fakePc = (scenario) => {
  const tile = (glyph, bg) =>
    "data:image/svg+xml;base64," +
    btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><rect width="48" height="48" rx="11" fill="${bg}"/><text x="24" y="31" font-size="20" text-anchor="middle" fill="#fff" font-family="Arial">${glyph}</text></svg>`);
  const apps = [
    ["Edge", "e", "#0b7bd6", true], ["Files", "F", "#d39b22", true], ["Spotify", "S", "#1db954", true], ["VS Code", "VS", "#2a7bd1", false],
    ["Discord", "D", "#5865f2", false], ["Steam", "St", "#1b2838", false], ["Lens Browser", "L", "#18181b", true], ["Notes", "N", "#18181b", false],
  ].map(([name, g, bg, running], i) => ({ id: "a" + i, name, icon: tile(g, bg), running }));
  const windows = [
    { id: "w1", app: "Spotify", title: "Harbour Lights - Neon Coast", icon: apps[2].icon, front: false },
    { id: "w2", app: "Lens Browser", title: "Lens - a calm desktop for Windows", icon: apps[6].icon, front: true },
    { id: "w3", app: "Files", title: "Downloads", icon: apps[1].icon, front: false },
  ];
  const art = "data:image/svg+xml;base64," + btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0f172a"/><stop offset=".55" stop-color="#7c3aed"/><stop offset="1" stop-color="#f472b6"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/><circle cx="210" cy="96" r="44" fill="#fde68a" opacity=".9"/><path d="M0 230 L70 170 L130 210 L200 150 L300 220 L300 300 L0 300Z" fill="#0b1020" opacity=".85"/></svg>`);
  const NativeWS = window.WebSocket;
  class FakeWS {
    constructor() {
      this.readyState = 0;
      this.ctr = 0;
      this.binaryType = "arraybuffer";
      setTimeout(() => {
        this.readyState = 1;
        this.aad = new Uint8Array(16).fill(9);
        this.onmessage?.({ data: JSON.stringify({ t: "challenge", c: "09".repeat(16), pc: "CAMPTOP" }) });
      }, 30);
    }
    push(obj) {
      const key = window.LensSeal.fromB64url("A".repeat(43));
      const f = window.LensSeal.frame(key, 1, this.ctr++, new TextEncoder().encode(JSON.stringify(obj)), this.aad);
      this.onmessage?.({ data: f.buffer });
    }
    send(bytes) {
      const key = window.LensSeal.fromB64url("A".repeat(43));
      const got = window.LensSeal.unframe(key, 0, new Uint8Array(bytes), this.aad);
      const m = JSON.parse(new TextDecoder().decode(got.plain));
      (window.__sent ||= []).push(m);
      if (m.t === "hello") {
        this.push({ t: "welcome", pc: "CAMPTOP", level: scenario.level || "full", apps });
        this.push({ t: "now", title: "Harbour Lights", artist: "Neon Coast", app: "Spotify", playing: true, positionMs: 83000, durationMs: 214000, volume: 62 });
        this.push({ t: "art", url: art });
        this.push({ t: "windows", list: windows });
      }
      if (m.t === "list") this.push({ t: "windows", list: windows });
    }
    close() {}
  }
  window.WebSocket = FakeWS;
  window.__NativeWS = NativeWS;
};

const browser = await chromium.launch();
const shots = [
  { name: "01-trackpad", tab: "pad", toured: true },
  { name: "02-tour", tab: "pad", toured: false },
  { name: "03-keys", tab: "keys", toured: true },
  { name: "04-media", tab: "media", toured: true },
  { name: "05-slides", tab: "media", toured: true, slides: true },
  { name: "06-apps", tab: "apps", toured: true },
  { name: "07-play", tab: "play", toured: true },
  { name: "08-controller", tab: "play", toured: true, controller: true },
  { name: "09-pairing", tab: "pad", unpaired: true },
  { name: "10-settings", tab: "pad", toured: true, sheet: true },
  { name: "11-limited", tab: "pad", toured: true, level: "remote" },
];
for (const s of shots) {
  const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.route("http://192.168.1.20:43121/**", (route) => {
    const u = new URL(route.request().url());
    const f = u.pathname === "/" ? "index.html" : u.pathname.slice(1);
    const p = path.join(pageDir, f);
    if (!fs.existsSync(p)) return route.fulfill({ status: 404, body: "" });
    route.fulfill({ status: 200, contentType: types[path.extname(p)] || "application/octet-stream", body: fs.readFileSync(p) });
  });
  await page.addInitScript(fakePc, { level: s.level });
  await page.addInitScript((toured) => localStorage.setItem("lens.mobile.prefs", JSON.stringify({ toured })), !!s.toured);
  await page.goto("http://192.168.1.20:43121/" + (s.unpaired ? "" : `#p=${ID}.${KEY}`));
  await page.waitForTimeout(250);
  if (!s.unpaired) await page.evaluate((t) => window.__lensMobile.setTab(t), s.tab);
  if (s.slides) await page.click('[data-seg="slides"]');
  if (s.controller) await page.evaluate(() => window.__lensMobile.showController("stars"));
  if (s.sheet) await page.evaluate(() => window.__lensMobile.openSheet());
  if (s.tab === "keys") await page.fill("#type", "See you at 7 ");
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(out, s.name + ".png") });
  await ctx.close();
}
await browser.close();
console.log("wrote", shots.length, "shots to", out);
