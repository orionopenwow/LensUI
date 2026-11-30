// Hold to size (docs/plans/window-size-flyout.md): what the flyout shows and how keys move
// between its choices. Pure, unit-tested in src/__tests__/sizeFlyout.test.ts.
import type { SizeFlyoutOpen } from "../types/generated";

export type Choice = { target: string; label: string };

/** Every choice in the order arrows walk them: layouts, sizes, monitors, then the bottom row. */
export function choices(o: SizeFlyoutOpen | null): Choice[] {
  if (!o) return [];
  return [
    ...o.layouts.map((l) => ({ target: `layout:${l.id}`, label: l.label })),
    ...o.sizes.map(([w, h]) => ({ target: `size:${w}x${h}`, label: sizeLabel(w, h) })),
    ...(o.monitors.length > 1 ? o.monitors.filter((m) => !m.current).map((m) => ({ target: `monitor:${m.number}`, label: `Move to monitor ${m.number}` })) : []),
    { target: "restore", label: "Restore" },
    { target: "windows-snap", label: "Windows snap layouts" },
  ];
}

/** "1280 × 720 (720p)". */
export function sizeLabel(w: number, h: number): string {
  const name: Record<string, string> = { "1280x720": "720p", "1600x900": "900p", "1920x1080": "1080p" };
  const n = name[`${w}x${h}`];
  return `${w} × ${h}${n ? ` (${n})` : ""}`;
}

/** "size:1366x768" from two typed numbers, or null with a reason. */
export function customTarget(w: string, h: string): { target: string } | { error: string } {
  const W = Number(w.trim());
  const H = Number(h.trim());
  if (!Number.isInteger(W) || !Number.isInteger(H)) return { error: "Type a width and a height in pixels." };
  if (W < 200 || H < 150) return { error: "The smallest size is 200 × 150." };
  if (W > 16384 || H > 16384) return { error: "That's bigger than any screen." };
  return { target: `size:${W}x${H}` };
}

/** Keyboard: the layouts grid is `cols` wide; everything after it is one row each. */
export function moveFocus(i: number, key: string, count: number, cols: number, gridCount: number): number {
  if (count === 0) return 0;
  const inGrid = i < gridCount;
  let n = i;
  if (key === "ArrowRight") n = i + 1;
  else if (key === "ArrowLeft") n = i - 1;
  else if (key === "ArrowDown") n = inGrid && i + cols < gridCount ? i + cols : inGrid ? gridCount : i + 1;
  else if (key === "ArrowUp") n = inGrid ? i - cols : i === gridCount ? gridCount - 1 : i - 1;
  else if (key === "Home") n = 0;
  else if (key === "End") n = count - 1;
  return Math.max(0, Math.min(count - 1, n));
}

/** Miniature rect inside a 100 × (100 / aspect) viewBox, with a 3-unit inset like the gutters. */
export function miniRect(frac: number[], aspect: number): { x: number; y: number; w: number; h: number } {
  const W = 100;
  const H = Math.round((100 / Math.max(0.5, Math.min(4, aspect || 16 / 9))) * 10) / 10;
  const g = 3;
  const [fx, fy, fw, fh] = frac;
  return { x: g + fx * (W - g * 2), y: g + fy * (H - g * 2), w: Math.max(1, fw * (W - g * 2) - (fw < 1 ? 1.5 : 0)), h: Math.max(1, fh * (H - g * 2) - (fh < 1 ? 1.5 : 0)) };
}
