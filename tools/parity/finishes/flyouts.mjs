// Dock finishes on the Dock's flyouts (docs/plans/dock-finishes-0.6.md › Parity): the hover preview,
// the music card, the app menu, the joined search panel and Dock-anchored Quick Settings, for a
// spread of finishes, in a dark and a light theme. Writes tools/parity/finishes/shots/fly-*.png.
//
//   node tools/robust/build.mjs && node tools/parity/finishes/flyouts.mjs
//   FINISHES=paper,neon  PRESETS=obsidian  FLYOUTS=menu,search            # subsets
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { serve, launch, openSurface, setConfig, here as robustDir } from "../../robust/lib.mjs";

const shots = join(robustDir, "../parity/finishes/shots");
mkdirSync(shots, { recursive: true });
const only = (env, list) => (process.env[env] ? process.env[env].split(",") : list);
const FINISHES = only("FINISHES", ["classic", "tint", "frost", "paper", "brushed", "neon", "saddle", "porcelain", "pods", "daylight", "bare"]);
const PRESETS = only("PRESETS", ["obsidian", "alabaster-daylight"]);
const FLYOUTS = only("FLYOUTS", ["hover", "music", "menu", "search", "qs"]);

const server = await serve();
const browser = await launch();
let failed = 0;

for (const preset of PRESETS) {
  const colorScheme = preset.includes("daylight") ? "light" : "dark";
  for (const fly of FLYOUTS) {
    for (const finish of FINISHES) {
      const qs = fly === "qs";
      const page = await openSurface(browser, server.base, {
        surface: qs ? "quicksettings" : "dock",
        preset,
        width: qs ? 404 : 1366,
        height: qs ? 580 : 640,
        reducedMotion: true,
        fixedTime: "2026-01-15T10:30:00",
        colorScheme,
      });
      await setConfig(page, new Function("c", `c.dock.finish='${finish}'; c.dock.edge='${finish === "tint" ? "chamfer" : "none"}';`));
      await page.waitForTimeout(150);
      if (qs) await page.evaluate(() => window.__lensEmit("lens://qs-tab", { tab: "quick", anchor: "bottom-right" }));
      if (fly === "hover") await page.locator(".dock-item >> nth=3").hover({ force: true });
      if (fly === "music") await page.locator('.dock-item[aria-label^="Spotify"]').hover({ force: true });
      if (fly === "menu") await page.locator(".dock-item >> nth=3").click({ button: "right", force: true });
      if (fly === "search") await page.locator(".dock-search-mag-btn").click({ force: true });
      await page.waitForTimeout(700);
      const file = join(shots, `fly-${preset}-${fly}-${finish}.png`);
      await page.screenshot({ path: file });
      const errs = [...page.problems.errors, ...(await page.collectRejections())];
      if (errs.length) { failed++; console.log(`FAIL ${preset} ${fly} ${finish}: ${errs[0]}`); }
      await page.context().close();
    }
  }
}
await browser.close();
server.close?.();
console.log(failed ? `${failed} failures` : "flyouts ok");
process.exit(failed ? 1 : 0);
