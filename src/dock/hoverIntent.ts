// Hover timing and window switching for Dock icons and their hover card (docs/DOCK_SMOOTHNESS.md).
// Pure, so the rules that keep the card usable are tested without a Dock.
import type { RunningWindow } from "../types/lens";

/** A card opens when the pointer rests on an icon this long, not on every icon it crosses. */
export const HOVER_INTENT_MS = 90;
/** Once a card is showing, or closed this recently, the next icon's card opens at once. */
export const HOVER_WARM_MS = 350;
/**
 * While one icon's card is open, how long the pointer must stay on another icon before the card
 * switches to it. Heading diagonally from an icon up to its card crosses the neighbouring icons;
 * switching at once (as it used to) replaced the card you were reaching for with the neighbour's,
 * which then closed under you. Crossing an icon on the way takes well under this.
 */
export const HOVER_SWITCH_MS = 140;

/**
 * How long to wait before showing an icon's card: 0 once the intent delay has already passed or
 * a card closed moments ago, HOVER_SWITCH_MS while another icon's card is open, else the intent
 * delay.
 */
export function hoverOpenDelay(s: { intended: boolean; otherCardOpen: boolean; sinceClosedMs: number }): number {
  if (s.intended) return 0;
  if (s.otherCardOpen) return HOVER_SWITCH_MS;
  if (s.sinceClosedMs < HOVER_WARM_MS) return 0;
  return HOVER_INTENT_MS;
}

/** A pointer position and when it was seen (performance.now()). */
export type PointerSample = { x: number; y: number; t: number };

/** How far back the pointer's heading is judged, in ms. */
export const AIM_WINDOW_MS = 90;

/**
 * Pure: is the pointer heading into the screen, towards the open card, rather than along the
 * Dock? Judged over the last AIM_WINDOW_MS: it moved at least 2 px inwards (up for a bottom Dock,
 * right for a left one…) and inwards is at least a quarter of its sideways travel. While this
 * holds, the open card is not swapped for the icon under the pointer: the pointer is only passing
 * over it on the way up. Sweeping along the Dock (mostly sideways) still switches.
 */
export function aimingAtCard(edge: "bottom" | "top" | "left" | "right", samples: readonly PointerSample[], now: number): boolean {
  const recent = samples.filter((s) => now - s.t <= AIM_WINDOW_MS);
  if (recent.length < 2) return false;
  const a = recent[0];
  const b = recent[recent.length - 1];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const inward = edge === "bottom" ? -dy : edge === "top" ? dy : edge === "left" ? dx : -dx;
  const along = edge === "bottom" || edge === "top" ? Math.abs(dx) : Math.abs(dy);
  return inward >= 2 && inward >= along * 0.25;
}

/**
 * How long the card stays after the pointer leaves the icon or the card. Long enough to cross the
 * gap to the card on a slow or diagonal path (and the same grace the native previews get,
 * PREVIEW_LEAVE_GRACE_MS in src-tauri/src/win_previews.rs), short enough to feel immediate.
 */
export const HOVER_CLOSE_MS = 260;

/**
 * Which window a click on an app's Dock icon goes to.
 *
 * - One window, or none of the app's windows in front: its main window (the backend focuses it,
 *   restoring it if minimized, or minimizes it when it is already in front).
 * - Several windows and one of them in front: the next one, so repeated clicks walk through them
 *   (the same as Alt+number). Minimizing only the front one used to leave the others in the way.
 */
export function activationTarget(wins: readonly RunningWindow[], primary: RunningWindow | undefined): number | null {
  if (!primary) return null;
  const focused = wins.findIndex((w) => w.isFocused);
  if (wins.length > 1 && focused >= 0) return wins[(focused + 1) % wins.length].hwnd;
  return primary.hwnd;
}
