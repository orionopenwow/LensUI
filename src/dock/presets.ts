/**
 * Quick looks: a few curated Dock looks at the top of Settings › Dock & Bar, so a new user can pick a
 * whole Dock in one click before meeting the detailed choices below. Each one sets only the Dock's
 * style (with that style's icon size), finish and rim; nothing else changes.
 */
import type { LensConfig } from "../types/lens";
import { configForStyle } from "./useStylePick";
import { dockEdgeOf, dockFinishOf, withDockEdge, withDockFinish } from "./finishes";
import { dockStyleOf } from "./styles";

export interface DockPreset {
  id: string;
  label: string;
  /** One short line under the name. */
  line: string;
  style: string;
  finish: string;
  edge: string;
}

export const DOCK_PRESETS: readonly DockPreset[] = [
  { id: "lens", label: "Lens", line: "The default: floating and matte", style: "floating", finish: "matte", edge: "none" },
  { id: "glass", label: "Glass", line: "Frosted, wallpaper shows through", style: "floating", finish: "frost", edge: "none" },
  { id: "taskbar", label: "Taskbar", line: "Full width, like Windows", style: "taskbar", finish: "charcoal", edge: "none" },
  { id: "minimal", label: "Minimal", line: "Just your icons", style: "minimal", finish: "bare", edge: "none" },
] as const;

/** The config a quick look produces. */
export function applyDockPreset(config: LensConfig, id: string): LensConfig {
  const p = DOCK_PRESETS.find((x) => x.id === id);
  if (!p) return config;
  return withDockEdge(withDockFinish(configForStyle(config, p.style), p.finish), p.edge);
}

/** The quick look the Dock wears right now, or null when it has been customised. */
export function activeDockPreset(config: LensConfig): string | null {
  const style = dockStyleOf(config), finish = dockFinishOf(config), edge = dockEdgeOf(config);
  return DOCK_PRESETS.find((p) => p.style === style && p.finish === finish && p.edge === edge)?.id ?? null;
}
