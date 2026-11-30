// A point inside this window, in physical screen pixels, for commands that place a window next to
// a button (Lens Magic under the orb, Lens Mini above the Dock).
//
// `window.screenX * devicePixelRatio` is wrong on a display set with mixed scaling: WebView2
// reports screenX in its own DIP layout, which doesn't line up with physical pixels on any display
// but the main one. The window's own physical position from Tauri always does.
import { getCurrentWindow } from "@tauri-apps/api/window";

export function physicalPoint(origin: { x: number; y: number }, cssX: number, cssY: number, dpr: number): { x: number; y: number } {
  return { x: Math.round(origin.x + cssX * dpr), y: Math.round(origin.y + cssY * dpr) };
}

/** The physical screen point of (cssX, cssY) inside this window. Falls back to screenX × dpr. */
export async function screenPoint(cssX: number, cssY: number): Promise<{ x: number; y: number }> {
  const dpr = window.devicePixelRatio || 1;
  try {
    const p = await getCurrentWindow().innerPosition();
    return physicalPoint(p, cssX, cssY, dpr);
  } catch {
    return physicalPoint({ x: window.screenX * dpr, y: window.screenY * dpr }, cssX, cssY, dpr);
  }
}
