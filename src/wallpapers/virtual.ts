/**
 * The wallpapers Lens draws itself, listed beside your own files: Backdrop Lab presets (shaders).
 * They play through the same wallpaper host and frame budgets as everything else
 * (docs/BACKDROP_LAB.md). Living themes' wallpapers retired in 0.6.
 */
import { allPresets, cssGradient, packPalette, tidyStops } from "../studio/backdrop/engine";
import { EMPTY_META, type Card } from "./model";

function five(colours: string[]): string[] {
  const out = colours.slice(0, 5);
  while (out.length < 5) out.push(out[out.length - 1] ?? "#1B1B22");
  return out.map((c) => c.toUpperCase());
}

/** Evenly picks five colours across a gradient's stops. */
function spread(colours: string[]): string[] {
  if (colours.length <= 5) return five(colours);
  return five([0, 1, 2, 3, 4].map((i) => colours[Math.round((i / 4) * (colours.length - 1))]));
}

let cache: Card[] | null = null;

export function virtualCards(): Card[] {
  if (cache) return cache;
  const presets: Card[] = allPresets().map((p) => ({
    id: `preset:${p.id}`,
    kind: "preset",
    name: p.name,
    detail: `Backdrop Lab · ${p.group}`,
    thumb: "",
    art: cssGradient(p.state),
    palette: spread(tidyStops(p.state.stops).map((s) => s.color)),
    meta: { ...EMPTY_META, tags: [p.group.toLowerCase()] },
  }));
  cache = presets;
  return cache;
}
