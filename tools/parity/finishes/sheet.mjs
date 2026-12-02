// Contact sheets for the flyout-finish rig: one sheet per theme and scene, every finish shot so far
// side by side with its name. node tools/parity/finishes/sheet.mjs [scene,...]
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { here as robustDir } from "../../robust/lib.mjs";
import { DOCK_FINISH_IDS } from "./scenes.mjs";

const shots = join(robustDir, "../parity/finishes/shots");
const want = (process.argv[2] || "").split(",").filter(Boolean);
const files = readdirSync(shots).filter((f) => f.startsWith("surf-") && f.endsWith(".png"));
const groups = new Map();
const PRESETS = ["obsidian", "alabaster-daylight", "catppuccin-mocha"];
const EDGES = ["chamfer", "pillow", "trench", "stepped", "lip", "groove", "razor"];
for (const f of files) {
  let rest = f.slice(5, -4);
  const preset = PRESETS.find((p) => rest.startsWith(p + "-")) ?? rest.split("-")[0];
  rest = rest.slice(preset.length + 1);
  let edge = "";
  const e = EDGES.find((x) => rest.endsWith("-" + x));
  if (e && DOCK_FINISH_IDS.some((id) => rest.slice(0, -(e.length + 1)).endsWith("-" + id))) { edge = "-" + e; rest = rest.slice(0, -edge.length); }
  const finish = DOCK_FINISH_IDS.find((id) => rest.endsWith("-" + id));
  if (!finish) continue;
  const scene = rest.slice(0, -(finish.length + 1));
  if (want.length && !want.includes(scene)) continue;
  const k = `${preset}|${scene}${edge}`;
  if (!groups.has(k)) groups.set(k, []);
  groups.get(k).push({ finish, f });
}
const mod = process.env.ROBUST_PLAYWRIGHT ? pathToFileURL(process.env.ROBUST_PLAYWRIGHT).href : "playwright";
const { chromium } = await import(mod);
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [k, list] of groups) {
  list.sort((a, b) => DOCK_FINISH_IDS.indexOf(a.finish) - DOCK_FINISH_IDS.indexOf(b.finish));
  const [preset, scene] = k.split("|");
  const imgs = list.map(({ finish, f }) => `<figure><img src="data:image/png;base64,${readFileSync(join(shots, f)).toString("base64")}"><figcaption>${finish}</figcaption></figure>`).join("");
  const wide = /topbar|selection/.test(scene);
  const cols = wide ? 2 : list.length > 16 ? 8 : 4;
  await page.setContent(`<style>body{margin:0;background:#556;font:12px system-ui;color:#fff}main{display:grid;grid-template-columns:repeat(${cols},max-content);gap:10px;padding:10px}figure{margin:0}img{display:block;max-width:${wide ? 900 : 380}px;background:repeating-conic-gradient(#778 0 25%,#99a 0 50%) 0 0/16px 16px}h1{font-size:14px;margin:10px}</style><h1>${scene} · ${preset}</h1><main>${imgs}</main>`);
  await page.waitForTimeout(100);
  const out = join(shots, `sheet-${preset}-${scene}.png`);
  await page.screenshot({ path: out, fullPage: true });
  console.log(out);
}
await browser.close();
