// Before/after of "File and folder icons" in the Desktop drawer (harness stand-in icons, see
// tools/parity/mock/shellIcons.ts).
//   node tools/robust/build.mjs && node tools/parity/fileicons/shoot.mjs [outDir]
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { serve, launch, openSurface, here as robustHere } from "../../robust/lib.mjs";

const out = process.argv[2] || join(robustHere, "../parity/fileicons/shots");
mkdirSync(out, { recursive: true });
const server = await serve();
const browser = await launch();
const errors = [];

async function shoot(mode, { preset = "obsidian", scheme, view, organise, tag = "" } = {}) {
  const size = organise ? [780, 600] : [384, 640];
  const p = await openSurface(browser, server.base, { surface: "desktopfolder", preset, width: size[0], height: size[1], query: `fileicons=${mode}`, settle: 900, deviceScaleFactor: 2, colorScheme: scheme });
  await p.evaluate(() => document.querySelector(".df-tab")?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  await p.waitForTimeout(900);
  if (view) {
    await p.click(".dfo-view");
    await p.click(`button[role="menuitemradio"]:has-text("${view}")`);
  }
  if (organise) {
    await p.click(".dfo-organise");
    await p.waitForTimeout(900);
  }
  await p.waitForTimeout(700);
  await p.screenshot({ path: join(out, `${tag || (view || "groups").toLowerCase()}-${mode}.png`) });
  if (p.problems.errors.length) errors.push(`${mode}: ${p.problems.errors.join(" | ")}`);
  await p.context().close();
}

for (const mode of ["minimal", "windows"]) {
  await shoot(mode);
  await shoot(mode, { view: "Types" });
  await shoot(mode, { view: "List" });
  await shoot(mode, { organise: true, tag: "organise" });
  await shoot(mode, { preset: "alabaster-daylight", scheme: "light", tag: "light" });
}
await browser.close();
server.close?.();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(`shots in ${out}`);
