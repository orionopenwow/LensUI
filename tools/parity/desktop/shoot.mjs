// Screenshots of the Desktop drawer and its Organise view, on the robust harness's sample desktop.
//   node tools/robust/build.mjs && node tools/parity/desktop/shoot.mjs [outDir]
// (in the cloud: ROBUST_PLAYWRIGHT=/opt/node22/lib/node_modules/playwright/index.mjs)
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { serve, launch, openSurface, here as robustHere } from "../../robust/lib.mjs";

const out = process.argv[2] || join(robustHere, "../parity/desktop/shots");
mkdirSync(out, { recursive: true });
const server = await serve();
const browser = await launch();
const errors = [];

const DRAWER = [384, 540];
const WIDE = [780, 600];

async function open(name, { preset = "obsidian", size = DRAWER, query = "", scheme } = {}) {
  const p = await openSurface(browser, server.base, { surface: "desktopfolder", preset, width: size[0], height: size[1], query, settle: 900, deviceScaleFactor: 2, colorScheme: scheme });
  await p.evaluate(() => document.querySelector(".df-tab")?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  await p.waitForTimeout(900);
  p.shot = async (file) => {
    await p.waitForTimeout(450);
    await p.screenshot({ path: join(out, `${file}.png`) });
    if (p.problems.errors.length) errors.push(`${file}: ${p.problems.errors.join(" | ")}`);
  };
  return p;
}
async function organise(p, mode = "advanced") {
  await p.setViewportSize({ width: WIDE[0], height: WIDE[1] });
  await p.click(".dfo-organise");
  await p.waitForTimeout(900);
  // Simple is the default; most shots below are of Advanced.
  await p.click(`.dfo-mode .lens-seg-btn:has-text("${mode === "simple" ? "Simple" : "Advanced"}")`);
  await p.waitForTimeout(400);
}

/** Pick Groups, Types or List from the drawer's View menu. */
async function view(p, name) {
  await p.click(".dfo-view");
  await p.click(`button[role="menuitemradio"]:has-text("${name}")`);
}

// Drawer: groups, types, list, view menu, item menu, group editor, light theme, icons shown.
let p = await open("home");
await p.shot("01-drawer-groups");
await p.click(".dfo-chip");
await p.shot("02-drawer-sort-menu");
await p.keyboard.press("Escape");
await view(p, "Types");
await p.shot("03-drawer-types");
await view(p, "List");
await p.click(".dfo-view");
await p.click('button[role="menuitemradio"]:has-text("Size")');
await p.shot("04-drawer-list-by-size");
await view(p, "Groups");
await p.click(".df-tile", { button: "right" });
await p.shot("05-drawer-item-menu");
await p.keyboard.press("Escape");
await p.click(".dfo-group-more");
await p.shot("06-drawer-group-editor");
await p.context().close();

p = await open("shown", { query: "icons=shown" });
await p.shot("07-drawer-icons-showing");
await p.context().close();

p = await open("light", { preset: "alabaster-daylight", scheme: "light" });
await p.shot("08-drawer-light");
await p.context().close();

// Organise, Simple: the one-tap tidy-up, a folder left out, done; light theme.
p = await open("organise-simple");
await organise(p, "simple");
await p.shot("09-organise-simple");
await p.click(".dfo-easy-tile >> nth=1");
await p.shot("09b-organise-simple-skip");
await p.click(".dfo-easy .dfo-approve .dfo-btn-primary");
await p.waitForTimeout(400);
await p.shot("09c-organise-simple-done");
await p.context().close();

p = await open("organise-simple-light", { preset: "alabaster-daylight", scheme: "light" });
await organise(p, "simple");
await p.shot("09d-organise-simple-light");
await p.context().close();

// Organise: by type into Desktop folders, edited, approved, undone; by date into Windows folders.
p = await open("organise");
await organise(p);
await p.shot("10-organise-by-type");
await p.click('.dfo-prow .dfo-tick >> nth=0');
await p.shot("11-organise-untick");
await p.click(".dfo-approve .dfo-btn-primary");
await p.waitForTimeout(400);
await p.shot("12-organise-done");
await p.click('.dfo-done .dfo-btn:has-text("Done")');
await p.waitForTimeout(900);
await p.setViewportSize({ width: DRAWER[0], height: DRAWER[1] });
await p.shot("13-drawer-undo-offer");
await p.context().close();

p = await open("organise-date");
await organise(p);
await p.click('.dfo-method:has-text("By date")');
await p.click('.dfo-target:has-text("Your Windows folders")');
await p.shot("14-organise-by-date-windows-folders");
await p.click('.dfo-target:has-text("Lens groups")');
await p.click('.dfo-method:has-text("By file type")');
await p.shot("15-organise-groups-only");
await p.context().close();

// Lens Magic: off, ready, suggestion.
p = await open("magic-off");
await organise(p);
await p.click('.dfo-method:has-text("Lens Magic")');
await p.shot("20-magic-off");
await p.context().close();

p = await open("magic", { query: "ai=on&aiDelay=1500" });
await organise(p);
await p.click('.dfo-method:has-text("Lens Magic")');
await p.fill(".dfo-hint", "keep school and money apart");
await p.shot("21-magic-ready");
await p.click('.dfo-magic .dfo-btn-primary');
await p.waitForTimeout(200);
await p.screenshot({ path: join(out, "22-magic-thinking.png") });
await p.waitForTimeout(1800);
await p.shot("23-magic-suggestion");
await p.context().close();

p = await open("magic-light", { preset: "alabaster-daylight", scheme: "light", query: "ai=on" });
await organise(p);
await p.click('.dfo-method:has-text("Lens Magic")');
await p.click('.dfo-magic .dfo-btn-primary');
await p.waitForTimeout(900);
await p.shot("24-magic-suggestion-light");
await p.context().close();

await browser.close();
server.close();
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(`[desktop] shots in ${out}`);
