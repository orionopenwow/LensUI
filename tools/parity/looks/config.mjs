// Shared by the looks parity rig (shoot.mjs) and the visual goldens (tools/visual/run.mjs).
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "../../..");

/** The built-in looks, read from src/themes/looks/packs.ts (bundled on the fly; it is TypeScript). */
export async function loadLookPacks() {
  const { build } = await import("esbuild");
  const out = join(here, "out-packs.mjs");
  await build({ entryPoints: [join(root, "src/themes/looks/packs.ts")], bundle: true, format: "esm", outfile: out, logLevel: "warning" });
  return (await import(pathToFileURL(out).href + "?v=" + Date.now())).LOOK_PACKS;
}

/**
 * The config change applyThemePack makes for a look (src/themes/packs.ts): accent, corners, icons,
 * window buttons and frame, folders, font, glass and blur. The harness's mock only sets the preset
 * id, so the rigs apply the rest the way Settings does. The body of a `(c) => …` that edits a config.
 */
export function lookConfig(pack) {
  const v = {
    accent: pack.accent, radius: pack.radius, iconTheme: pack.iconTheme, iconShape: pack.iconShape, controlStyle: pack.controlStyle, frameStyle: pack.frameStyle,
    folder: pack.folderTheme, font: pack.look?.font, glass: pack.glass, blur: pack.blur,
  };
  return `const v = ${JSON.stringify(v)};
    c.theme.accentMode = "custom"; c.theme.customAccent = v.accent; c.theme.borderRadius = v.radius; c.theme.accentTintStrength = 0;
    c.iconStyle = { theme: v.iconTheme, shape: v.iconShape };
    c.windowControls = { ...c.windowControls, style: v.controlStyle, frameStyle: v.frameStyle };
    if (c.folderStyle) c.folderStyle.theme = v.folder;
    if (v.font) c.theme.fontFamily = v.font;
    if (v.glass !== undefined) c.theme.glassOpacity = v.glass;
    if (v.blur !== undefined) c.theme.blurPx = v.blur;
  `;
}

/** What the "finish" button on the Current theme card adds: the look's Dock finish and rim. */
export function lookDockConfig(pack) {
  const d = pack.look?.dock ?? {};
  return `c.dock.finish = ${JSON.stringify(d.finish || "classic")}; c.dock.edge = ${JSON.stringify(d.edge || "none")};`;
}
