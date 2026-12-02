// Flyouts in the Dock's style, live (DESIGN.md §3.9): changing the Dock's finish or rim repaints every
// open flyout at once, and going back to Classic restores the theme's look exactly. For each window
// it records the panel's paint in Classic, switches through a light material, a dark one with a
// rim, glass and Bare, then back to Classic, checking each step. Settings must never take the finish.
//
//   node tools/robust/build.mjs && node tools/robust/flyout-finish-live.mjs
import { serve, launch, openSurface, setConfig } from "./lib.mjs";

const WINDOWS = [
  { surface: "quicksettings", panel: ".qs-panel", size: [404, 580] },
  { surface: "launcher", panel: ".ln-shell", size: [780, 640] },
  { surface: "palette", panel: ".pal-shell", size: [660, 460] },
  { surface: "widgets", panel: ".lens-flyout-host", size: [360, 680] },
  { surface: "magicsearch", panel: ".msearch", size: [420, 520] },
  { surface: "overview", panel: ".ov-shell", size: [1120, 700] },
];
const server = await serve();
const browser = await launch();
const fails = [];
const paint = (page, sel) =>
  page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const cs = getComputedStyle(el);
    return { bg: cs.backgroundImage + "|" + cs.backgroundColor, fg: cs.color, shadow: cs.boxShadow, body: document.body.className, accent: document.body.style.getPropertyValue("--lens-accent-ui") };
  }, sel);
const set = (page, finish, edge) => setConfig(page, new Function("c", `c.dock.finish='${finish}'; c.dock.edge='${edge}';`)).then(() => page.waitForTimeout(80));

for (const preset of ["obsidian", "alabaster-daylight"]) {
  for (const w of WINDOWS) {
    const page = await openSurface(browser, server.base, { surface: w.surface, preset, width: w.size[0], height: w.size[1], reducedMotion: true, colorScheme: preset.includes("daylight") ? "light" : "dark" });
    const tag = `${preset} ${w.surface}`;
    // New installs start on Matte; Classic is the theme's own look, the baseline here.
    await set(page, "classic", "none");
    const classic = await paint(page, w.panel);
    if (!classic) { fails.push(`${tag}: no ${w.panel}`); await page.context().close(); continue; }
    await set(page, "paper", "none");
    const paper = await paint(page, w.panel);
    if (!paper.body.includes("df-paper")) fails.push(`${tag}: Paper not on body (${paper.body})`);
    if (paper.bg === classic.bg) fails.push(`${tag}: Paper did not repaint the panel`);
    if (!/rgb\((1[0-9]|2[0-9]|3[0-9]), /.test(paper.fg)) fails.push(`${tag}: Paper text is not dark (${paper.fg})`);
    if (!paper.accent) fails.push(`${tag}: no accent fitted to Paper`);
    await set(page, "saddle", "groove");
    const saddle = await paint(page, w.panel);
    if (saddle.bg === paper.bg) fails.push(`${tag}: Saddle did not repaint the panel`);
    if (!saddle.body.includes("de-groove")) fails.push(`${tag}: rim not on body`);
    if (!/rgb\(2[45][0-9], /.test(saddle.fg)) fails.push(`${tag}: Saddle text is not light (${saddle.fg})`);
    await set(page, "frost", "none");
    const frost = await paint(page, w.panel);
    if (frost.accent) fails.push(`${tag}: a theme-coloured finish kept a fitted accent`);
    if (frost.body.includes("de-groove") || frost.body.includes("df-saddle")) fails.push(`${tag}: old classes left behind (${frost.body})`);
    await set(page, "bare", "none");
    const bare = await paint(page, w.panel);
    if (bare.bg !== classic.bg || bare.fg !== classic.fg) fails.push(`${tag}: Bare changed the panel`);
    await set(page, "classic", "none");
    const back = await paint(page, w.panel);
    for (const k of ["bg", "fg", "shadow"]) if (back[k] !== classic[k]) fails.push(`${tag}: back to Classic, ${k} differs: ${back[k].slice(0, 80)} vs ${classic[k].slice(0, 80)}`);
    if (back.body.trim() !== "lens-fx df-classic") fails.push(`${tag}: Classic body classes "${back.body}"`);
    const errs = [...page.problems.errors, ...(await page.collectRejections())];
    if (errs.length) fails.push(`${tag}: ${errs[0]}`);
    console.log(`${tag}: checked`);
    await page.context().close();
  }
}
// Settings wears the finish on its window, live, while a finish preview inside it keeps its own
// finish on the theme's tokens: a Classic preview's plate never takes Paper's colour.
{
  const page = await openSurface(browser, server.base, { surface: "settings", width: 1024, height: 700, reducedMotion: true });
  await page.locator(".cc-nav-btn").filter({ hasText: /Dock/ }).first().click();
  await page.waitForTimeout(500);
  await set(page, "classic", "none");
  const before = await page.evaluate(() => {
    const p = document.querySelector(".dfp.df-classic .dfp-plate");
    return p ? getComputedStyle(p).backgroundColor + "|" + getComputedStyle(p).backgroundImage : null;
  });
  await set(page, "paper", "chamfer");
  const st = await page.evaluate(() => {
    const p = document.querySelector(".dfp.df-classic .dfp-plate");
    return {
      body: document.body.className,
      shell: getComputedStyle(document.querySelector(".cc-shell")).backgroundColor,
      preview: p ? getComputedStyle(p).backgroundColor + "|" + getComputedStyle(p).backgroundImage : null,
    };
  });
  if (!/df-paper/.test(st.body)) fails.push(`settings does not carry the finish: "${st.body}"`);
  if (before === null || st.preview === null) fails.push("settings: no Classic finish preview found on Dock & Bar");
  else if (before !== st.preview) fails.push(`settings: the Classic preview changed with the window's finish (${before} → ${st.preview})`);
  console.log(`settings: checked (window ${st.shell})`);
  await page.context().close();
}
await browser.close();
server.close?.();
for (const f of fails) console.log(`FAIL ${f}`);
console.log(fails.length ? `${fails.length} failures` : "flyout finish live ok");
process.exit(fails.length ? 1 : 0);
