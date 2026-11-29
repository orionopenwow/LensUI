// 0.6: Backdrop Lab is the one animated desktop (docs/plans/backdrops-0.6.md). The wallpaper side
// runs in Lens Core (src-tauri/src/backdrop_migration.rs); theme packs live here, so this applies
// the living-pack swap, says what changed once, and offers Undo for now in Settings.
import { invoke } from "@tauri-apps/api/core";
import type { LensConfig } from "../../types/lens";
import { applyThemePack, packById } from "../../themes/packs";
import type * as Gen from "../../types/generated";
import { presetById } from "./engine/presets";

export type BackdropNotice = Gen.BackdropNotice;

/** Mirrors PACK_MAP in backdrop_migration.rs (a test keeps the two equal). */
export const PACK_MAP: Record<string, string> = {
  "living-sky": "tokyo-night",
  "living-moonlight": "midnight",
  "living-seasons": "everforest-dark",
  "living-golden-hour": "gruvbox-warm",
  "living-weather": "nord-frost",
  "living-tides": "solarized-matte",
  "living-city-night": "cyberpunk-amber",
  "living-aurora": "everforest-dark",
  "living-desert": "gruvbox-warm",
};

/** Retired Playground and living scene id → the Backdrop Lab preset that replaced it (mirrors
 *  SCENE_MAP in src-tauri/src/backdrop_migration.rs; a test keeps them in step). */
export const SCENE_TO_PRESET: Record<string, string> = {
  aurora: "nature-polar-curtain",
  "living-aurora": "nature-polar-curtain",
  starfield: "lens-nebula",
  constellation: "lens-nebula",
  "living-moonlight": "lens-nebula",
  "living-tides": "nature-moon-sea",
  rain: "nature-moon-sea",
  "living-golden-hour": "nature-afternoon-wall",
  "living-desert": "nature-afternoon-wall",
  "living-seasons": "nature-afternoon-wall",
  "living-city-night": "pattern-midnight-tiles",
  flow: "soft-lagoon",
  ink: "soft-lagoon",
  sand: "glass-night-drive",
  "living-sky": "lens-nebula",
  "sky-clock": "lens-nebula",
  "living-weather": "lens-nebula",
  ambient: "lens-nebula",
};

/** The preset a "play this look" request means: a preset id, or a retired scene's replacement. */
export function presetIdFor(sceneOrPreset: string): string | null {
  const id = sceneOrPreset.trim().toLowerCase();
  if (presetById(id)) return id;
  return SCENE_TO_PRESET[id] ?? null;
}

const packLabel = (id: string | null | undefined) => (id ? packById(id)?.label ?? id : "");

/** The one line the person sees. */
export function noticeText(n: BackdropNotice): string {
  const pack = packLabel(n.packTo);
  if (n.presetName && pack) return `Live wallpapers now come from Backdrop Lab. Yours is now ${n.presetName}, and your theme is now ${pack}.`;
  if (n.presetName) return `Live wallpapers now come from Backdrop Lab. Yours is now ${n.presetName}.`;
  if (pack) return `Living themes have retired. Your theme is now ${pack}, the closest match.`;
  return "Live wallpapers now come from Backdrop Lab.";
}

/** Swaps a living pack (the active one and the day/night schedule's) for its closest regular pack. */
export function swapLivingPacks(cfg: LensConfig): LensConfig {
  let next = cfg;
  const active = cfg.theme?.preset;
  if (active && PACK_MAP[active]) next = applyThemePack(next, PACK_MAP[active]);
  const sched = next.themeSchedule;
  if (sched && (PACK_MAP[sched.dayPack ?? ""] || PACK_MAP[sched.nightPack ?? ""])) {
    next = {
      ...next,
      themeSchedule: {
        ...sched,
        dayPack: PACK_MAP[sched.dayPack ?? ""] ?? sched.dayPack,
        nightPack: PACK_MAP[sched.nightPack ?? ""] ?? sched.nightPack,
      },
    };
  }
  return next;
}

/** Dock, once after start: apply the pack swap and send the notice as a Lens notification. */
export async function deliverBackdropNotice(): Promise<void> {
  const n = await invoke<BackdropNotice | null>("backdrop_migration_notice");
  if (!n) return;
  if (n.packTo) {
    const cfg = await invoke<LensConfig>("get_config");
    const next = swapLivingPacks(cfg);
    if (next !== cfg) await invoke("save_config_cmd", { newConfig: next });
  }
  await invoke("push_notification_cmd", {
    title: "Live wallpapers moved to Backdrop Lab",
    body: `${noticeText(n)} To pick another or undo for now, open Settings › Appearance › Wallpaper.`,
    appName: "Lens",
    category: "system",
  });
}
