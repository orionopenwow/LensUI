// Screenshots Lens Magic as Lens's headline (docs/LENS_MAGIC.md): Settings › Lens Magic opening on
// Meet Lens Magic, Make it yours (routines with step checks, skills), the AI engine with the other
// cloud AIs, and the orb flyout with your routines and the engine label. Dark and light.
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
  { id: "settings-meet", q: "surface=settings&tab=ai%23meet&magic=claude", size: [1180, 900], expect: [".mm-hero", ".mm-promise", ".mm-place"], scrollTo: ".mm" },
  { id: "settings-proof", q: "surface=settings&tab=ai%23meet&magic=local", size: [1180, 900], expect: [".mm-proof"], scrollTo: ".mm", click: ".mm-proof-btn >> nth=3" },
  { id: "settings-make", q: "surface=settings&tab=ai%23make&magicstore=1&magic=claude", size: [1180, 1100], expect: [".ms-step-check.ok", ".ms-step-check.bad", ".ms-item"], scrollTo: '[data-guide-id="lensmagic.studio"]' },
  { id: "settings-make-empty", q: "surface=settings&tab=ai%23make", size: [1180, 760], expect: [".ms-chip"], scrollTo: '[data-guide-id="lensmagic.studio"]' },
  { id: "settings-engine", q: "surface=settings&tab=ai%23engine&magic=cloud", size: [1180, 1100], expect: ['[data-guide-id="lensmagic.anymodel"]', '.tux-seg [role="radio"]'], scrollTo: '[data-guide-id="lensmagic.anymodel"]' },
  { id: "flyout-routines", q: "surface=lensmagic&magicapp=browser&magicstore=1&magic=claude", size: [420, 700], expect: [".lmg-chip-routine", ".lmg-engine"] },
  { id: "flyout-typed-routine", q: "surface=lensmagic&magicapp=code&magicstore=1&magic=local", size: [420, 620], type: "run focus", expect: ['.lmg-row-label:has-text("Run Focus")'] },
];
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2" };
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
    const pg = await browser.newPage({ viewport: { width: sc.size[0], height: sc.size[1] }, deviceScaleFactor: scale });
    const errors = [];
    pg.on("pageerror", (e) => errors.push(e.message));
    await pg.goto(`${base}/harness.html?${sc.q}&preset=${preset}`);
    await pg.waitForTimeout(1400);
    if (sc.scrollTo) await pg.locator(sc.scrollTo).first().scrollIntoViewIfNeeded().catch((e) => errors.push(`scroll: ${e.message.slice(0, 80)}`));
    if (sc.type) await pg.locator(".lmg-ask input").fill(sc.type);
    if (sc.click) await pg.locator(sc.click).first().click({ timeout: 3000 }).catch((e) => errors.push(`click: ${e.message.slice(0, 80)}`));
    await pg.waitForTimeout(700);
    if (sc.scrollTo)
      await pg.evaluate((sel) => {
        const el = document.querySelector(sel);
        if (!el) return;
        el.scrollIntoView({ block: "start" });
        // Leave room for the page header and the section's own title above it.
        let p = el.parentElement;
        while (p && !(p.scrollHeight > p.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(p).overflowY))) p = p.parentElement;
        if (p) p.scrollTop -= 130;
      }, sc.scrollTo.replace(/ >> .*/, ""));
    await pg.waitForTimeout(200);
    for (const sel of sc.expect) if (!(await pg.locator(sel).count())) errors.push(`missing ${sel}`);
    await pg.screenshot({ path: join(shots, `${preset}-${sc.id}.png`) });
    report.push({ preset, scene: sc.id, ok: !errors.length, errors });
    console.log(`${errors.length ? "FAIL" : "ok  "} ${preset} ${sc.id}${errors.length ? " " + errors.join(" | ") : ""}`);
    await pg.close();
  }
}
await browser.close();
srv.close();
await writeFile(join(shots, "brand-report.json"), JSON.stringify(report, null, 2));
if (report.some((r) => !r.ok)) process.exit(1);
